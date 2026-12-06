import { db } from './firebaseConfig.js';
import { collection, getDocs, doc, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { showToast } from './toast.js';
import { getSystemSettings, setSystemSettings } from './systemSettings.js';

let usersCache = [];
let editingUserUsername = null;
let currentSettings = null;

// --- Initialize Settings Page ---
export async function initSettings() {
    console.log("⚙️ Initializing Settings...");
    currentSettings = await getSystemSettings();

    // Tab Logic
    const tabs = document.querySelectorAll('.settings-nav-item');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            document.querySelectorAll('.settings-section').forEach(s => s.classList.add('d-none'));
            const targetId = tab.getAttribute('data-tab');
            document.getElementById(targetId).classList.remove('d-none');

            // Re-render data when switching tabs (optional but good for freshness)
            if (targetId === 'general-settings') renderGeneralSettings();
            if (targetId === 'approval-center') loadDeleteRequests();
            if (targetId === 'whatsapp-settings') renderWhatsAppSettings();
            if (targetId === 'template-settings') loadWhatsAppTemplates();
            if (targetId === 'email-settings') console.log("📧 Email Reporting tab active");
            if (targetId === 'dashboard-settings') renderDashboardSettings();
            if (targetId === 'theme-settings') renderThemeSettings();
            if (targetId === 'password-requests') loadPasswordRequests();
            if (targetId === 'system-status') refreshSystemLogs();
            if (targetId === 'data-cleanup') initDataCleanupSection();
        });
    });

    // Permission Check
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    if (currentUser.role !== 'admin') {
        const restricted = ['user-management', 'general-settings', 'whatsapp-settings', 'dashboard-settings', 'data-cleanup'];
        restricted.forEach(id => {
            const container = document.getElementById(id);
            if (container) {
                container.innerHTML = `
                    <div class="alert alert-danger m-4">
                        <i class="fas fa-lock me-2"></i> Access Denied. Only Admins can access these settings.
                    </div>
                `;
            }
        });

        // Specific check for Theme Settings tab if not an admin
        const hasThemeAccess = currentUser.allowedModules && currentUser.allowedModules.includes('theme-settings');
        if (!hasThemeAccess) {
            const themeTabBtn = document.querySelector('[data-tab="theme-settings"]');
            if (themeTabBtn) themeTabBtn.remove();

            const themeSection = document.getElementById('theme-settings');
            if (themeSection) themeSection.remove();
        }
        return;
    }

    await loadUserList();
    renderGeneralSettings();
    renderWhatsAppSettings();
    renderDashboardSettings();
    await loadWhatsAppTemplates();
}

// --- Load User List ---
// --- Load User List ---
window.loadUserList = async function () {
    const container = document.getElementById('userListContainer');
    if (!container) return;

    container.innerHTML = `
        <tr>
            <td colspan="4" class="text-center py-5 text-muted">
                <i class="fas fa-circle-notch fa-spin fa-2x mb-3 text-primary"></i>
                <div class="small">Syncing user data...</div>
            </td>
        </tr>`;

    try {
        const querySnapshot = await getDocs(collection(db, "users"));
        usersCache = [];
        querySnapshot.forEach((doc) => {
            usersCache.push(doc.data());
        });

        renderUserList();
    } catch (error) {
        console.error("Error loading users:", error);
        container.innerHTML = `
             <tr>
                <td colspan="4" class="text-center py-4 text-danger">
                    <i class="fas fa-exclamation-triangle me-2"></i> Failed to load users: ${error.message}
                </td>
            </tr>`;
    }
}

// --- Render Table ---
function renderUserList() {
    const container = document.getElementById('userListContainer');
    if (!container) return;
    container.innerHTML = '';

    if (usersCache.length === 0) {
        container.innerHTML = `
            <tr>
                <td colspan="4" class="text-center text-muted py-5">
                    No users found in the system.
                </td>
            </tr>`;
        return;
    }

    // Sort logic (Admin first)
    usersCache.sort((a, b) => {
        if (a.role === 'admin' && b.role !== 'admin') return -1;
        if (a.role !== 'admin' && b.role === 'admin') return 1;
        return a.username.localeCompare(b.username);
    });

    usersCache.forEach(user => {
        const isAdmin = user.role === 'admin';
        const roleLabel = isAdmin ? 'Administrator' : 'User';
        const roleBadge = isAdmin
            ? '<span class="badge bg-dark text-warning border border-warning"><i class="fas fa-crown me-1"></i>Admin</span>'
            : '<span class="badge bg-light text-secondary border">User</span>';

        let modulesSummary = '<span class="text-muted small">No Access</span>';
        if (isAdmin) {
            modulesSummary = '<span class="text-success small fw-bold"><i class="fas fa-check-circle me-1"></i> Full Access</span>';
        } else if (user.allowedModules && user.allowedModules.length > 0) {
            modulesSummary = `<span class="text-primary small fw-bold"><i class="fas fa-layer-group me-1"></i> ${user.allowedModules.length} Modules</span>`;
        }

        const avatarInitial = (user.fullName || user.username).charAt(0).toUpperCase();

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td class="ps-4">
                <div class="d-flex align-items-center">
                    <div class="avatar-initial bg-white border shadow-sm text-primary me-3" style="width: 40px; height: 40px; font-size: 1.1rem; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold;">
                        ${avatarInitial}
                    </div>
                    <div>
                        <div class="fw-bold text-dark">${user.fullName || 'Unknown'}</div>
                        <div class="small text-muted">@${user.username}</div>
                    </div>
                </div>
            </td>
            <td>${roleBadge}</td>
            <td>${modulesSummary}</td>
            <td>
                <div class="d-flex align-items-center">
                    <span class="badge ${user.isOnline ? 'bg-success' : 'bg-secondary'} rounded-circle p-1 me-2" style="width: 10px; height: 10px;"></span>
                    <div class="small text-muted">
                        ${user.lastLogin ? new Date(user.lastLogin).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric', hour12: true }) : 'Never'}
                    </div>
                </div>
            </td>
            <td class="text-end pe-4">
                <button class="btn btn-sm btn-white border shadow-sm fw-bold px-3" onclick="openUserManagementModal('${user.username}')">
                    <i class="fas fa-cog me-1 text-secondary"></i> Manage
                </button>
            </td>
        `;
        container.appendChild(tr);
    });
}

function stringToColor(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const c = (hash & 0x00FFFFFF).toString(16).toUpperCase();
    return '#' + "00000".substring(0, 6 - c.length) + c;
}

// ================= UNIFIED MODAL LOGIC =================

window.openUserManagementModal = function (username) {
    console.log("🟢 Opening User Management for:", username);
    const user = usersCache.find(u => u.username === username);
    if (!user) return;

    editingUserUsername = username;

    // Set Hidden Field if exists (ensure HTML matches)
    const hiddenInput = document.getElementById('manageUsernameHidden');
    if (hiddenInput) hiddenInput.value = username;

    // Update Title
    const titleEl = document.getElementById('manageModalTitle');
    if (titleEl) titleEl.innerText = `Manage: ${user.fullName || username}`;

    // 1. Populate Manage Tab
    const roleSelect = document.getElementById('manageRoleSelect');
    if (roleSelect) roleSelect.value = user.role || 'user';

    const passInput = document.getElementById('managePasswordInput');
    if (passInput) passInput.value = '';

    const defaultPageSelect = document.getElementById('manageDefaultPage');
    if (defaultPageSelect) defaultPageSelect.value = user.defaultPage || 'dashboardPage';

    const zoomLevelSelect = document.getElementById('manageZoomLevel');
    if (zoomLevelSelect) zoomLevelSelect.value = user.zoomLevel || '100';

    // 2. Render & Populate Privileges
    renderModulePermissions(user);

    // Show Modal
    const modalEl = document.getElementById('userManagementModal');
    if (modalEl) {
        const modal = new bootstrap.Modal(modalEl);
        modal.show();
    } else {
        console.error("🔴 Modal 'userManagementModal' not found in DOM");
    }
}

function renderModulePermissions(user) {
    const container = document.getElementById('modulePermissionsContainer');
    if (!container) return;

    const modules = [
        { id: 'homePage', label: 'Home Page (Landing)' },
        { id: 'dashboardPage', label: 'Dashboard' },
        { id: 'bookingPage', label: 'Booking' },
        { id: 'buyerManagementPage', label: 'Trims - Buyer Library' },
        { id: 'reportPage', label: 'Trims - Reports' },
        { id: 'embEntryPage', label: 'Emb Entry' },
        { id: 'embReportPage', label: 'Emb Report' },
        { id: 'buyerNotesPage', label: 'Buyer Notes' },
        { id: 'merchandisingPage', label: 'Merchandising (Packing List)' },
        { id: 'merchandisingBuyersPage', label: 'Merch - Manage Buyers' },
        { id: 'myTasksPage', label: 'My Tasks' },
        { id: 'myDiaryPage', label: 'My Diary' },
        { id: 'profilePage', label: 'My Profile' },
        { id: 'theme-settings', label: 'Theme Customization (Settings)' }
    ];

    let html = '';
    modules.forEach(mod => {
        const isChecked = user.allowedModules && user.allowedModules.includes(mod.id) ? 'checked' : '';
        html += `
            <div class="perm-item d-flex justify-content-between align-items-center p-2 border-bottom">
                <span class="perm-label">${mod.label}</span>
                <div class="form-check form-switch m-0">
                    <input class="form-check-input perm-check" type="checkbox" value="${mod.id}" id="perm_${mod.id}" ${isChecked}>
                </div>
            </div>
        `;
    });
    container.innerHTML = html;
}


window.saveUserManagement = async function () {
    if (!editingUserUsername) return;

    const role = document.getElementById('manageRoleSelect').value;
    const defaultPage = document.getElementById('manageDefaultPage').value;
    const zoomLevel = document.getElementById('manageZoomLevel').value;
    // Password (optional)
    const password = document.getElementById('managePasswordInput').value;

    // Collect Permissions
    const allowedModules = [];
    document.querySelectorAll('.perm-check:checked').forEach(cb => {
        allowedModules.push(cb.value);
    });

    try {
        const userRef = doc(db, "users", editingUserUsername);
        const updateData = {
            role: role,
            defaultPage: defaultPage,
            zoomLevel: zoomLevel,
            allowedModules: allowedModules
        };

        if (password && password.trim() !== "") {
            updateData.password = password.trim();
        }

        const { updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await updateDoc(userRef, updateData);

        // Update Cache
        const userIdx = usersCache.findIndex(u => u.username === editingUserUsername);
        if (userIdx !== -1) {
            usersCache[userIdx] = { ...usersCache[userIdx], ...updateData };
        }

        showToast(`User ${editingUserUsername} updated successfully!`, 'success');

        // Close Modal
        const modalEl = document.getElementById('userManagementModal');
        const modal = bootstrap.Modal.getInstance(modalEl);
        modal.hide();

        // Refresh Table
        renderUserList();

        await logActivity('Admin: Update User', `Updated profile/permissions for @${editingUserUsername}`, 'Settings');

    } catch (error) {
        console.error("Error updating user:", error);
        showToast("Failed to update user.", 'error');
    }
}

window.deleteUser = async function () {
    if (!editingUserUsername) return;

    // Simple confirm
    if (!await window.showConfirm(`Are you sure you want to permanently delete user "${editingUserUsername}"? This cannot be undone.`)) {
        return;
    }

    // Prevent deleting self
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    if (currentUser.username === editingUserUsername) {
        alert("You cannot delete your own admin account.");
        return;
    }

    try {
        const { deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await deleteDoc(doc(db, "users", editingUserUsername));

        showToast('User deleted.', 'success');

        const deletedUsername = editingUserUsername;
        const modalEl = document.getElementById('userManagementModal');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();

        await loadUserList();
        await logActivity('Admin: Delete User', `Permanently deleted user account: @${deletedUsername}`, 'Settings');
    } catch (error) {
        console.error("Delete Error:", error);
        showToast('Delete failed: ' + error.message, 'error');
    }
}

window.generateRandomPass = function () {
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let pass = "";
    for (let i = 0; i < 8; i++) {
        pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const passInput = document.getElementById('managePasswordInput');
    if (passInput) passInput.value = pass;
}

// ================= SYSTEM SETTINGS LOGIC =================

async function renderGeneralSettings() {
    const { loadNotices } = await import('./notice.js');
    if (typeof loadNotices === 'function') await loadNotices();
}


function renderWhatsAppSettings() {
    if (!currentSettings) return;
    const { whatsapp } = currentSettings;

    const renderTable = (id, list) => {
        const tbody = document.getElementById(id);
        if (!tbody) return;
        tbody.innerHTML = list.map((c, i) => `
            <tr>
                <td class="fw-bold text-dark">${c.name}</td>
                <td><code class="text-primary">${c.number}</code></td>
                <td class="text-end">
                    <button class="btn btn-sm btn-outline-danger" onclick="removeWhatsAppContact('${id === 'waIndividualBody' ? 'individual' : 'full_report'}', ${i})">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
        `).join("");
        if (list.length === 0) {
            tbody.innerHTML = '<tr><td colspan="3" class="text-center py-3 text-muted">No contacts added.</td></tr>';
        }
    };

    renderTable("waIndividualBody", whatsapp.individual || []);
    renderTable("waFullBody", whatsapp.full_report || []);
}

window.addWhatsAppContact = function (type) {
    const modalEl = document.getElementById('addContactModal');
    if (!modalEl) return;

    // Reset fields
    document.getElementById('addContactTypeHidden').value = type;
    document.getElementById('addContactName').value = '';
    document.getElementById('addContactNumber').value = '';

    const modal = new bootstrap.Modal(modalEl);
    modal.show();
};

window.saveNewContact = async function () {
    const type = document.getElementById('addContactTypeHidden').value;
    const name = document.getElementById('addContactName').value.trim();
    const number = document.getElementById('addContactNumber').value.trim();

    if (!name || !number) {
        showToast("Please enter both name and number.", "warning");
        return;
    }

    if (!currentSettings.whatsapp[type]) currentSettings.whatsapp[type] = [];
    currentSettings.whatsapp[type].push({ name, number });

    if (await setSystemSettings(currentSettings)) {
        renderWhatsAppSettings();
        showToast("Contact added successfully.", "success");

        // Close Modal
        const modalEl = document.getElementById('addContactModal');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();
    }
};

window.removeWhatsAppContact = async function (type, index) {
    if (!await window.showConfirm("Are you sure?")) return;

    currentSettings.whatsapp[type].splice(index, 1);

    if (await setSystemSettings(currentSettings)) {
        renderWhatsAppSettings();
        showToast("Contact removed.", "warning");
    }
};

function renderDashboardSettings() {
    if (!currentSettings) return;

    // 1. Populate Active View Dropdowns 
    const activeMonthSelect = document.getElementById("activeMonthSelect");
    const activeYearSelect = document.getElementById("activeYearSelect");

    if (activeMonthSelect) {
        activeMonthSelect.value = currentSettings.dashboard?.activeMonth || "all";
    }

    if (activeYearSelect) {
        const years = currentSettings.dashboard?.availableYears || [];
        activeYearSelect.innerHTML = '<option value="all">All Years</option>' +
            years.map(y => `<option value="${y}">${y}</option>`).join("");
        activeYearSelect.value = currentSettings.dashboard?.activeYear || "all";
    }

    // 2. Render Year Badges
    const container = document.getElementById("yearListContainer");
    if (!container) return;

    const years = currentSettings.dashboard?.availableYears || [];
    container.innerHTML = years.map(y => `
        <div class="badge bg-white text-dark border p-2 d-flex align-items-center gap-2">
            <span>${y}</span>
            <i class="fas fa-times-circle text-danger cursor-pointer" onclick="removeYear('${y}')" style="cursor: pointer;"></i>
        </div>
    `).join("");
}

window.saveActiveView = async function () {
    const month = document.getElementById("activeMonthSelect").value;
    const year = document.getElementById("activeYearSelect").value;

    if (!currentSettings.dashboard) currentSettings.dashboard = {};
    currentSettings.dashboard.activeMonth = month;
    currentSettings.dashboard.activeYear = year;

    if (await setSystemSettings(currentSettings)) {
        showToast("Dashboard active view updated.");
    }
};

window.addNewYear = async function () {
    const year = await window.showPrompt("Enter year (e.g. 2025):");
    if (!year || isNaN(year)) return;

    if (!currentSettings.dashboard) currentSettings.dashboard = { availableYears: [] };
    if (currentSettings.dashboard.availableYears.includes(year)) {
        return showToast("Year already exists.", "warning");
    }

    currentSettings.dashboard.availableYears.push(year);
    currentSettings.dashboard.availableYears.sort((a, b) => b - a); // Descending

    if (await setSystemSettings(currentSettings)) {
        renderDashboardSettings();
        showToast("Year added.");
    }
};

window.removeYear = async function (year) {
    if (!await window.showConfirm(`Remove year ${year}?`)) return;

    currentSettings.dashboard.availableYears = currentSettings.dashboard.availableYears.filter(y => y !== year);

    if (await setSystemSettings(currentSettings)) {
        renderDashboardSettings();
        showToast("Year removed.", "warning");
    }
};

// ================= SYSTEM LOGS LOGIC =================

window.refreshSystemLogs = function () {
    console.log("🔄 Refreshing System Logs...");
    const container = document.getElementById('consoleLogViewer');
    if (!container) return;

    if (!window.appLogs || window.appLogs.length === 0) {
        container.innerHTML = '<div class="text-center text-muted mt-5">No logs captured yet.</div>';
        return;
    }

    // Scroll to bottom after render
    container.innerHTML = window.appLogs.map((entry, index) => {
        const timeStr = entry.time.toLocaleTimeString([], { hour12: false }); // 24h format for terminal feel
        let typeClass = '';
        if (entry.type === 'warn') typeClass = 'warn';
        if (entry.type === 'error') typeClass = 'error';

        return `
            <div class="log-line">
                <span class="log-ts">[${timeStr}]</span>
                <span class="log-content ${typeClass}">${escapeHtml(entry.msg)}</span>
            </div>
        `;
    }).join("");

    container.scrollTop = container.scrollHeight;
};

window.clearSystemLogs = function () {
    window.appLogs = [];
    refreshSystemLogs();
    showToast("Logs cleared.");
};

function escapeHtml(text) {
    if (!text) return '';
    return text.replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// --- Deletion Approvals Logic ---
// (Load, Approve, Reject logic above)

// --- WhatsApp Template Management ---
async function loadWhatsAppTemplates() {
    const { getWhatsAppTemplate } = await import('./systemSettings.js');

    // Load EMB Send Selected template
    const embSendSelected = document.getElementById('template_emb_send_selected');
    if (embSendSelected) {
        const template = await getWhatsAppTemplate('emb_send_selected');
        embSendSelected.value = template;
    }

    // Load EMB Full Report template
    const embFullReport = document.getElementById('template_emb_full_report');
    if (embFullReport) {
        const template = await getWhatsAppTemplate('emb_full_report');
        embFullReport.value = template;
    }
}

/**
 * Handle save button click for WhatsApp templates
 * @param {string} templateKey - e.g. 'emb_send_selected' or 'emb_full_report'
 */
window.saveWhatsAppTemplate = async function (templateKey) {
    console.log(`💾 Attempting to save WhatsApp template: ${templateKey}`);
    const textarea = document.getElementById(`template_${templateKey}`);
    if (!textarea) {
        console.error(`🔴 Critical Error: Textarea template_${templateKey} not found in DOM.`);
        showToast("Error finding input field.", "error");
        return;
    }

    const content = textarea.value;
    if (!content.trim()) {
        showToast("Template cannot be empty.", "warning");
        return;
    }

    const cardBody = textarea.closest('.pro-card-body');
    const button = cardBody ? cardBody.querySelector('button') : null;
    const originalBtnHtml = button ? button.innerHTML : 'Save Changes';

    try {
        if (button) {
            button.disabled = true;
            button.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Persisting...';
        }

        // Use the imported functions directly for reliability
        const currentData = await getSystemSettings();
        if (!currentData.whatsapp_templates) currentData.whatsapp_templates = {};

        currentData.whatsapp_templates[templateKey] = content;

        console.log("📤 Sending updated settings to Firestore...", currentData);
        const success = await setSystemSettings(currentData);

        if (success) {
            currentSettings = currentData; // Update local state
            showToast("Template saved successfully!", "success");
            console.log("✅ Successfully saved and updated local cache.");
        } else {
            console.error("❌ Failed to save template. setSystemSettings returned false.");
            showToast("Failed to save to database.", "error");
        }
    } catch (error) {
        console.error("🔴 Exception during saveWhatsAppTemplate:", error);
        showToast("A system error occurred. Check logs.", "error");
    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = originalBtnHtml;
        }
    }
};

window.loadDeleteRequests = async function () {
    const container = document.getElementById('deleteRequestsContainer');
    if (!container) return;

    container.innerHTML = '<tr><td colspan="4" class="text-center py-4"><i class="fas fa-sync fa-spin me-2"></i>Loading requests...</td></tr>';

    try {
        const { getModulePath, db_notes } = await import('./storage.js');
        const { collection, getDocs, query, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

        const path = getModulePath('buyer_notes');
        const q = query(collection(db_notes, path), where('status', '==', 'pending_deletion'));
        const snapshot = await getDocs(q);

        if (snapshot.empty) {
            container.innerHTML = `
                <tr>
                    <td colspan="4" class="text-center py-5 text-muted">
                        <i class="fas fa-check-circle fa-3x mb-3 d-block opacity-25"></i>
                        No pending deletion requests.
                    </td>
                </tr>`;
            return;
        }

        container.innerHTML = snapshot.docs.map(docSnap => {
            const data = docSnap.data();
            return `
                <tr>
                    <td>
                        <div class="fw-bold">${data.buyerName}</div>
                        <div class="extra-small text-muted">${data.description || 'No description'}</div>
                    </td>
                    <td>
                        <div class="small text-muted">${data.comments || '-'}</div>
                        <div class="badge bg-light text-dark border extra-small mt-1">${data.logicCode || 'No code'}</div>
                    </td>
                    <td>
                        <div class="small fw-bold">${data.deletionRequestedBy || 'User'}</div>
                        <div class="extra-small text-muted">${data.deletionRequestedAt ? new Date(data.deletionRequestedAt).toLocaleString() : '-'}</div>
                    </td>
                    <td class="text-end">
                        <button class="btn btn-sm btn-success me-1" onclick="approveNoteDeletion('${docSnap.id}')" title="Permanently Delete">
                            <i class="fas fa-check me-1"></i>Approve
                        </button>
                        <button class="btn btn-sm btn-outline-danger" onclick="rejectNoteDeletion('${docSnap.id}')" title="Restore Note">
                            <i class="fas fa-times me-1"></i>Reject
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

    } catch (error) {
        console.error("Error loading delete requests:", error);
        container.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-danger">Error: ${error.message}</td></tr>`;
    }
};

window.approveNoteDeletion = async function (id) {
    if (!confirm("Are you sure you want to PERMANENTLY delete this note? This cannot be undone.")) return;

    try {
        const { getModulePath, db_notes } = await import('./storage.js');
        const { doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

        const path = getModulePath('buyer_notes');
        await deleteDoc(doc(db_notes, path, id));

        showToast("Note deleted permanently", "success");
        loadDeleteRequests();
    } catch (error) {
        console.error("Approval failed:", error);
        showToast("Failed to delete note", "error");
    }
};

window.rejectNoteDeletion = async function (id) {
    if (!confirm("Reject deletion and restore this note to Active status?")) return;

    try {
        const { getModulePath, db_notes } = await import('./storage.js');
        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

        const path = getModulePath('buyer_notes');
        await updateDoc(doc(db_notes, path, id), {
            status: 'active',
            deletionRequestedBy: null,
            deletionRequestedAt: null
        });

        showToast("Note restored to active status", "info");
        loadDeleteRequests();
    } catch (error) {
        console.error("Rejection failed:", error);
        showToast("Failed to restore note", "error");
    }
};

// ================= THEME SETTINGS LOGIC =================

const THEME_PRESETS = {
    'rich-indigo': { sidebarBg: '#312e81', sidebarText: '#e0e7ff', topbarBg: '#1e1b4b', chartColor: '#6366f1', primaryColor: '#6366f1', primaryHover: '#4f46e5' },
    'royal-teal': { sidebarBg: '#0f4c75', sidebarText: '#e0f2fe', topbarBg: '#082f49', chartColor: '#0ea5e9', primaryColor: '#0ea5e9', primaryHover: '#0284c7' },
    'forest-emerald': { sidebarBg: '#064e3b', sidebarText: '#d1fae5', topbarBg: '#022c22', chartColor: '#10b981', primaryColor: '#10b981', primaryHover: '#059669' },
    'deep-crimson': { sidebarBg: '#7f1d1d', sidebarText: '#fee2e2', topbarBg: '#450a0a', chartColor: '#f43f5e', primaryColor: '#f43f5e', primaryHover: '#e11d48' },
    'premium-slate': { sidebarBg: '#1e293b', sidebarText: '#cbd5e1', topbarBg: '#0f172a', chartColor: '#2563eb', primaryColor: '#2563eb', primaryHover: '#1d4ed8' },
    'clean-white': { sidebarBg: '#f8fafc', sidebarText: '#334155', topbarBg: '#f1f5f9', chartColor: '#2563eb', primaryColor: '#2563eb', primaryHover: '#1d4ed8' },
};

window.applyPresetTheme = function (presetKey) {
    const theme = THEME_PRESETS[presetKey];
    if (!theme) return;

    // Update color pickers
    document.getElementById('themeSidebarBg').value = theme.sidebarBg;
    document.getElementById('themeSidebarText').value = theme.sidebarText;
    document.getElementById('themeTopbarBg').value = theme.topbarBg;
    document.getElementById('themeChartColor').value = theme.chartColor;

    // Save and apply immediately
    localStorage.setItem('userCustomTheme', JSON.stringify(theme));
    localStorage.setItem('themeVersion', '2');
    applyThemeVariables(theme);

    // Highlight the active card
    document.querySelectorAll('.theme-preset-card').forEach(c => c.classList.remove('active-preset'));
    const activeCard = document.getElementById('preset-' + presetKey);
    if (activeCard) activeCard.classList.add('active-preset');

    showToast(`Theme "${presetKey.replace('-', ' ')}" applied!`, 'success');
};

window.renderThemeSettings = function () {
    const savedTheme = JSON.parse(localStorage.getItem('userCustomTheme') || '{}');

    document.getElementById('themeSidebarBg').value = savedTheme.sidebarBg || '#1e293b';
    document.getElementById('themeSidebarText').value = savedTheme.sidebarText || '#cbd5e1';
    document.getElementById('themeTopbarBg').value = savedTheme.topbarBg || '#0f172a';
    document.getElementById('themeChartColor').value = savedTheme.chartColor || '#2563eb';
}

window.saveThemeSettings = function () {
    const sidebarBg = document.getElementById('themeSidebarBg').value;
    const sidebarText = document.getElementById('themeSidebarText').value;
    const topbarBg = document.getElementById('themeTopbarBg').value;
    const chartColor = document.getElementById('themeChartColor').value;

    const theme = {
        sidebarBg,
        sidebarText,
        topbarBg,
        chartColor
    };

    localStorage.setItem('userCustomTheme', JSON.stringify(theme));
    applyThemeVariables(theme);
    showToast("Theme settings saved and applied!", "success");
}

window.resetThemeSettings = function () {
    localStorage.removeItem('userCustomTheme');
    document.getElementById('themeSidebarBg').value = '#312e81';
    document.getElementById('themeSidebarText').value = '#e0e7ff';
    document.getElementById('themeTopbarBg').value = '#1e1b4b';
    document.getElementById('themeChartColor').value = '#6366f1';

    const root = document.documentElement;
    root.style.removeProperty('--dynamic-sidebar-bg');
    root.style.removeProperty('--dynamic-sidebar-text');
    root.style.removeProperty('--dynamic-topbar-bg');
    root.style.removeProperty('--dynamic-chart-primary');
    root.style.removeProperty('--dynamic-primary');
    root.style.removeProperty('--dynamic-primary-hover');

    showToast("Theme reset to factory defaults.", "info");
}

function applyThemeVariables(theme) {
    if (!theme) return;
    const root = document.documentElement;
    if (theme.sidebarBg) root.style.setProperty('--dynamic-sidebar-bg', theme.sidebarBg);
    if (theme.sidebarText) root.style.setProperty('--dynamic-sidebar-text', theme.sidebarText);
    if (theme.topbarBg) root.style.setProperty('--dynamic-topbar-bg', theme.topbarBg);
    if (theme.chartColor) root.style.setProperty('--dynamic-chart-primary', theme.chartColor);
    if (theme.primaryColor) {
        root.style.setProperty('--dynamic-primary', theme.primaryColor);
        root.style.setProperty('--dynamic-primary-hover', theme.primaryHover || theme.primaryColor);
    }
}

// --- Password Recovery Management ---
window.loadPasswordRequests = async function () {
    const container = document.getElementById('passwordRequestsContainer');
    if (!container) return;

    container.innerHTML = '<tr><td colspan="3" class="text-center py-4"><i class="fas fa-sync fa-spin me-2"></i>Listening for requests...</td></tr>';

    try {
        const { collection, getDocs, query, where, orderBy } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const { db } = await import('./firebaseConfig.js');

        const q = query(collection(db, "password_requests"), where('status', '==', 'pending'), orderBy('timestamp', 'desc'));
        const snapshot = await getDocs(q);

        if (snapshot.empty) {
            container.innerHTML = `
                <tr>
                    <td colspan="3" class="text-center py-5 text-muted">
                        <i class="fas fa-key fa-3x mb-3 d-block opacity-10"></i>
                        No pending password requests.
                    </td>
                </tr>`;
            return;
        }

        container.innerHTML = snapshot.docs.map(docSnap => {
            const data = docSnap.data();
            return `
                <tr>
                    <td class="ps-4">
                        <div class="fw-bold text-dark">@${data.username}</div>
                    </td>
                    <td>
                        <div class="small text-muted">${new Date(data.timestamp).toLocaleString()}</div>
                    </td>
                    <td class="text-end pe-4">
                        <button class="btn btn-sm btn-success" onclick="approvePasswordRequest('${docSnap.id}', '${data.username}')">
                            <i class="fas fa-check me-1"></i>Approve & New Pass
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

    } catch (error) {
        console.error("Error loading password requests:", error);
        container.innerHTML = `<tr><td colspan="3" class="text-center py-4 text-danger">Error: ${error.message}</td></tr>`;
    }
};

window.approvePasswordRequest = async function (requestId, username) {
    document.getElementById('approvalReqIdHidden').value = requestId;
    document.getElementById('approvalUserHidden').value = username;
    document.getElementById('approvalTargetUser').textContent = `@${username}`;
    document.getElementById('approvalNewPassInput').value = Math.random().toString(36).slice(-8);

    const modalEl = document.getElementById('passApprovalModal');
    if (modalEl) {
        const modal = new bootstrap.Modal(modalEl);
        modal.show();
    }
};

window.generateApprovalPass = function () {
    document.getElementById('approvalNewPassInput').value = Math.random().toString(36).slice(-8);
};

window.confirmPasswordApproval = async function () {
    const requestId = document.getElementById('approvalReqIdHidden').value;
    const username = document.getElementById('approvalUserHidden').value;
    const newPass = document.getElementById('approvalNewPassInput').value.trim();

    if (!newPass) return showToast("Please set a password", "warning");

    try {
        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const { db } = await import('./firebaseConfig.js');

        // 1. Update User Record
        const userRef = doc(db, "users", username);
        await updateDoc(userRef, { password: newPass });

        // 2. Approve Request & Provide Password for Reveal
        const reqRef = doc(db, "password_requests", requestId);
        await updateDoc(reqRef, {
            status: 'approved',
            newPassword: newPass
        });

        showToast(`Request approved for ${username}`, "success");

        // Close Modal
        const modalEl = document.getElementById('passApprovalModal');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();

        loadPasswordRequests();
    } catch (error) {
        console.error("Approval failed:", error);
        showToast("Failed to approve request", "error");
    }
};

// =====================================================
// ===== TRIMS BOOKING DATA CLEANUP FUNCTIONS ==========
// =====================================================

// Store matched IDs from preview for safe deletion
let _cleanupMatchedIds = [];

/**
 * Called when Data Cleanup tab is activated - resets UI state
 */
function initDataCleanupSection() {
    _cleanupMatchedIds = [];
    const executeBtn = document.getElementById('executeCleanupBtn');
    if (executeBtn) executeBtn.disabled = true;
    const previewBox = document.getElementById('cleanupPreviewBox');
    if (previewBox) {
        previewBox.innerHTML = `
            <i class="fas fa-search fa-2x mb-3" style="color: #cbd5e1;"></i>
            <p class="text-muted mb-0">Click <strong>Preview Matching Records</strong> to see how many entries will be deleted.</p>
        `;
    }
    console.log('🧹 Data Cleanup section initialized');
}

/**
 * Sets quick preset date ranges
 * @param {number|string} preset - Number of days or 'month'
 */
window.setCleanupPreset = function (preset) {
    const today = new Date();
    let startDate, endDate;

    if (preset === 'month') {
        // Current month
        startDate = new Date(today.getFullYear(), today.getMonth(), 1);
        endDate = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    } else {
        // Last N days (from N days ago up to yesterday)
        endDate = new Date(today);
        endDate.setDate(endDate.getDate() - 1); // yesterday
        startDate = new Date(today);
        startDate.setDate(startDate.getDate() - parseInt(preset));
    }

    const fmt = d => d.toISOString().split('T')[0];
    const startEl = document.getElementById('cleanupStartDate');
    const endEl = document.getElementById('cleanupEndDate');
    if (startEl) startEl.value = fmt(startDate);
    if (endEl) endEl.value = fmt(endDate);

    // Highlight active preset button
    ['preset5Btn', 'preset10Btn', 'preset30Btn', 'presetMonthBtn'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
            btn.classList.remove('btn-secondary', 'btn-outline-secondary');
            btn.classList.add('btn-outline-secondary');
        }
    });
    const presetMap = { 5: 'preset5Btn', 10: 'preset10Btn', 30: 'preset30Btn', 'month': 'presetMonthBtn' };
    const activeBtn = document.getElementById(presetMap[preset]);
    if (activeBtn) {
        activeBtn.classList.remove('btn-outline-secondary');
        activeBtn.classList.add('btn-secondary');
    }

    // Reset preview since dates changed
    _cleanupMatchedIds = [];
    const executeBtn = document.getElementById('executeCleanupBtn');
    if (executeBtn) executeBtn.disabled = true;

    showToast(`Date range set: ${fmt(startDate)} → ${fmt(endDate)}`, 'info');
};

/**
 * Previews how many booking records fall in the selected date range
 */
window.previewTrimsCleanup = async function () {
    const startVal = document.getElementById('cleanupStartDate')?.value;
    const endVal = document.getElementById('cleanupEndDate')?.value;

    if (!startVal || !endVal) {
        showToast('Please select both Start Date and End Date.', 'warning');
        return;
    }

    if (startVal > endVal) {
        showToast('Start Date cannot be after End Date.', 'warning');
        return;
    }

    const previewBtn = document.getElementById('previewCleanupBtn');
    const previewBox = document.getElementById('cleanupPreviewBox');
    const executeBtn = document.getElementById('executeCleanupBtn');

    // Loading state
    if (previewBtn) {
        previewBtn.disabled = true;
        previewBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i> Searching...';
    }
    if (previewBox) {
        previewBox.innerHTML = '<i class="fas fa-spinner fa-spin fa-2x mb-3" style="color: #6366f1;"></i><p class="text-muted mb-0">Scanning booking records...</p>';
    }

    try {
        const { getActiveDb, getBookingsPath } = await import('./storage.js');
        const { collection, getDocs, query, where, orderBy } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

        const dbInstance = getActiveDb();
        const path = getBookingsPath();

        // Query by date range
        const q = query(
            collection(dbInstance, path),
            where('bookingDate', '>=', startVal),
            where('bookingDate', '<=', endVal),
            orderBy('bookingDate', 'desc')
        );

        const snapshot = await getDocs(q);
        _cleanupMatchedIds = snapshot.docs.map(d => d.id);
        const count = _cleanupMatchedIds.length;

        if (count === 0) {
            previewBox.innerHTML = `
                <i class="fas fa-check-circle fa-2x mb-3" style="color: #22c55e;"></i>
                <p class="fw-bold mb-1" style="color: #15803d;">No Records Found</p>
                <p class="text-muted small mb-0">No booking entries exist between <strong>${startVal}</strong> and <strong>${endVal}</strong>.</p>
            `;
            if (executeBtn) executeBtn.disabled = true;
        } else {
            previewBox.innerHTML = `
                <i class="fas fa-exclamation-circle fa-2x mb-3" style="color: #ef4444;"></i>
                <p class="fw-bold fs-4 mb-1" style="color: #ef4444;">${count} Record${count > 1 ? 's' : ''} Found</p>
                <p class="text-muted small mb-0">
                    Between <strong>${startVal}</strong> and <strong>${endVal}</strong>.<br>
                    Clicking <em>Delete Booking Records</em> will permanently remove all ${count} entries.
                </p>
            `;
            if (executeBtn) executeBtn.disabled = false;
            showToast(`${count} record${count > 1 ? 's' : ''} found in selected range.`, 'warning');
        }

    } catch (err) {
        console.error('❌ Preview Error:', err);
        previewBox.innerHTML = `<i class="fas fa-times-circle fa-2x mb-3 text-danger"></i><p class="text-danger mb-0">Error: ${err.message}</p>`;
        showToast('Failed to fetch records: ' + err.message, 'error');
    } finally {
        if (previewBtn) {
            previewBtn.disabled = false;
            previewBtn.innerHTML = '<i class="fas fa-search me-2"></i> Preview Matching Records';
        }
    }
};

/**
 * Batch deletes the previously previewed booking records from Firestore
 */
window.executeTrimsDataCleanup = async function () {
    if (!_cleanupMatchedIds || _cleanupMatchedIds.length === 0) {
        showToast('No records to delete. Please run a preview first.', 'warning');
        return;
    }

    const count = _cleanupMatchedIds.length;
    const startVal = document.getElementById('cleanupStartDate')?.value;
    const endVal = document.getElementById('cleanupEndDate')?.value;

    const confirmed = await window.showConfirm(
        `⚠️ You are about to permanently delete ${count} booking record${count > 1 ? 's' : ''} between ${startVal} and ${endVal}. This action CANNOT be undone. Proceed?`
    );

    if (!confirmed) return;

    const executeBtn = document.getElementById('executeCleanupBtn');
    const previewBtn = document.getElementById('previewCleanupBtn');
    const activityLog = document.getElementById('cleanupActivityLog');

    if (executeBtn) {
        executeBtn.disabled = true;
        executeBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i> Deleting...';
    }
    if (previewBtn) previewBtn.disabled = true;

    let deletedCount = 0;
    let failedCount = 0;

    try {
        const { getActiveDb, getBookingsPath } = await import('./storage.js');
        const { writeBatch, doc, collection } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

        const dbInstance = getActiveDb();
        const path = getBookingsPath();

        // Firestore batch allows max 500 ops per batch
        const BATCH_SIZE = 490;
        const chunks = [];
        for (let i = 0; i < _cleanupMatchedIds.length; i += BATCH_SIZE) {
            chunks.push(_cleanupMatchedIds.slice(i, i + BATCH_SIZE));
        }

        for (const chunk of chunks) {
            const batch = writeBatch(dbInstance);
            chunk.forEach(id => {
                const docRef = doc(dbInstance, path, id);
                batch.delete(docRef);
            });
            await batch.commit();
            deletedCount += chunk.length;
        }

        // Update activity log
        const now = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
        const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
        if (activityLog) {
            activityLog.innerHTML = `
                <div class="d-flex align-items-center gap-2 mb-2">
                    <i class="fas fa-check-circle text-success"></i>
                    <span class="fw-bold text-dark">Cleanup Successful</span>
                    <span class="badge bg-danger ms-auto">${deletedCount} deleted</span>
                </div>
                <div class="text-muted">
                    Range: <strong>${startVal}</strong> → <strong>${endVal}</strong><br>
                    Executed by: <strong>@${currentUser.username || 'admin'}</strong> at ${now}
                </div>
            `;
        }

        // Reset state
        _cleanupMatchedIds = [];

        // Reset preview box
        const previewBox = document.getElementById('cleanupPreviewBox');
        if (previewBox) {
            previewBox.innerHTML = `
                <i class="fas fa-check-circle fa-2x mb-3" style="color: #22c55e;"></i>
                <p class="fw-bold mb-1" style="color: #15803d;">Deletion Complete</p>
                <p class="text-muted small mb-0">${deletedCount} booking record${deletedCount > 1 ? 's' : ''} permanently deleted.</p>
            `;
        }

        showToast(`✅ ${deletedCount} record${deletedCount > 1 ? 's' : ''} deleted successfully.`, 'success');
        console.log(`🧹 Admin cleanup: ${deletedCount} booking records deleted from ${startVal} to ${endVal}`);

    } catch (err) {
        console.error('❌ Cleanup Delete Error:', err);
        failedCount = _cleanupMatchedIds.length - deletedCount;
        showToast(`Deletion failed: ${err.message}`, 'error');

        if (activityLog) {
            activityLog.innerHTML = `
                <div class="d-flex align-items-center gap-2">
                    <i class="fas fa-times-circle text-danger"></i>
                    <span class="text-danger fw-bold">Error during cleanup: ${err.message}</span>
                </div>
            `;
        }
    } finally {
        if (executeBtn) {
            executeBtn.disabled = true; // Keep disabled after delete
            executeBtn.innerHTML = '<i class="fas fa-trash-alt me-2"></i> Delete Booking Records';
        }
        if (previewBtn) previewBtn.disabled = false;
    }
};
