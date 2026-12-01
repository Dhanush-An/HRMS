import { useState, useEffect, useCallback } from 'react';
import {
    Clock,
    CheckCircle,
    XCircle,
    Filter,
    Search,
    Plus,
    User,
    CalendarDays,
    MessageSquare
} from 'lucide-react';
import api from '../../api';

interface PermissionRequest {
    _id: string;
    id?: string;
    employeeId: string;
    employeeName: string;
    branchId: string;
    date: string;
    startTime: string;
    endTime: string;
    reason: string;
    status: 'Pending' | 'Approved' | 'Rejected' | 'Declined';
    approvedBy?: string;
    adminRemarks?: string;
    createdAt: string;
}

interface Employee {
    id: string;
    employeeId?: string;
    name: string;
    department: string;
    branchId: string;
    status?: string;
}

const normalizeStatus = (status?: string): 'Pending' | 'Approved' | 'Rejected' => {
    if (status === 'Approved') return 'Approved';
    if (status === 'Rejected' || status === 'Declined') return 'Rejected';
    return 'Pending';
};

const formatTime12Hour = (time?: string) => {
    if (!time) return '—';
    const [hoursStr, minutesStr] = time.split(':');
    const hours = parseInt(hoursStr, 10);
    if (Number.isNaN(hours) || !minutesStr) return time;
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const hour12 = hours % 12 || 12;
    return `${hour12}:${minutesStr} ${ampm}`;
};

const formatDisplayDate = (value?: string) => {
    if (!value) return '—';
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return value;
    return dt.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
};

const Permissions = () => {
    const [permissions, setPermissions] = useState<PermissionRequest[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [showApplyModal, setShowApplyModal] = useState(false);
    const [includeInactive, setIncludeInactive] = useState(false);

    // Filter State
    const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
    const [searchQuery, setSearchQuery] = useState('');

    // Approval/Rejection Remarks Modal State
    const [reviewModal, setReviewModal] = useState<{
        isOpen: boolean;
        permission: PermissionRequest | null;
        action: 'Approved' | 'Rejected';
        remarks: string;
        submitting: boolean;
    }>({
        isOpen: false,
        permission: null,
        action: 'Approved',
        remarks: '',
        submitting: false
    });

    const [user] = useState<any>(() => {
        const stored = localStorage.getItem('user');
        return stored ? JSON.parse(stored) : null;
    });

    const role = (user?.role || '').toLowerCase();
    const isSuperAdmin = role === 'admin';
    const isBranchManager = role === 'subadmin';
    const isHR = role === 'hr' || role.includes('human resource') || role.includes('hr executive') || role.includes('hr manager');
    const isManagement = isSuperAdmin || isBranchManager || isHR;
    // Only admin and branch manager (subadmin) can approve or reject requests
    const isApprover = isSuperAdmin || isBranchManager;

    // New Permission Form
    const [formData, setFormData] = useState(() => ({
        employeeId: (!isManagement && user?.id) ? user.id : '',
        date: new Date().toISOString().split('T')[0],
        startTime: '10:00',
        endTime: '11:00',
        reason: ''
    }));

    const fetchData = useCallback(async () => {
        if (!user) return;
        try {
            let permUrl = '/api/permissions/my';
            if (isManagement) {
                permUrl = !isSuperAdmin && user?.branchId
                    ? `/api/permissions/branch/${encodeURIComponent(user.branchId)}`
                    : '/api/permissions';
            }

            const promises: Promise<any>[] = [api.get(permUrl)];
            if (isManagement) {
                promises.push(api.get('/api/employees'));
            }

            const results = await Promise.all(promises);
            const permRes = results[0];
            const empRes = results[1];

            if (permRes.ok) {
                const data = await permRes.json();
                setPermissions(Array.isArray(data) ? data : []);
            }
            if (empRes && empRes.ok) {
                const empData = await empRes.json();
                setEmployees(Array.isArray(empData) ? empData : []);
            }
        } catch (error) {
            console.error("Error fetching permissions data:", error);
        }
    }, [user, isManagement, isSuperAdmin]);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchData();
        }, 0);

        // Keep employee/manager statuses automatically synced
        const interval = setInterval(fetchData, 10000);
        const handleFocus = () => fetchData();
        window.addEventListener('focus', handleFocus);
        return () => {
            clearTimeout(timer);
            clearInterval(interval);
            window.removeEventListener('focus', handleFocus);
        };
    }, [fetchData]);

    const handleApplyPermission = async (e: React.FormEvent) => {
        e.preventDefault();

        const targetEmployeeId = !isManagement ? user.id : formData.employeeId;
        let emp = employees.find(e => e.id === targetEmployeeId || e.employeeId === targetEmployeeId);

        if (!emp && !isManagement) {
            emp = { id: user.id, name: user.name, branchId: user.branchId || 'BR001', department: user.department };
        } else if (!emp) {
            alert("Error: Employee records not loaded or invalid selection.");
            return;
        }

        try {
            const payload = {
                ...formData,
                employeeId: targetEmployeeId,
                employeeName: emp.name,
                branchId: emp.branchId || user.branchId || 'BR001'
            };

            const response = await api.post('/api/permissions', payload);

            if (response.ok) {
                setShowApplyModal(false);
                fetchData();
                setFormData({
                    employeeId: !isManagement ? user.id : '',
                    date: new Date().toISOString().split('T')[0],
                    startTime: '10:00',
                    endTime: '11:00',
                    reason: ''
                });
            } else {
                const err = await response.json();
                alert(`Failed to submit request: ${err.message}`);
            }
        } catch (error: any) {
            console.error("Error applying for permission:", error);
            alert(`Failed to submit request: ${error.message}`);
        }
    };

    const openReviewModal = (permission: PermissionRequest, action: 'Approved' | 'Rejected') => {
        setReviewModal({
            isOpen: true,
            permission,
            action,
            remarks: permission.adminRemarks || '',
            submitting: false
        });
    };

    const handleConfirmStatusUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!reviewModal.permission || reviewModal.submitting) return;

        setReviewModal(prev => ({ ...prev, submitting: true }));
        try {
            const targetId = reviewModal.permission._id || reviewModal.permission.id!;
            const response = await api.put(`/api/permissions/${targetId}/status`, {
                status: reviewModal.action,
                approvedBy: user?.name || user?.role,
                adminRemarks: reviewModal.remarks.trim()
            });

            if (response.ok) {
                setReviewModal({
                    isOpen: false,
                    permission: null,
                    action: 'Approved',
                    remarks: '',
                    submitting: false
                });
                fetchData();
            } else {
                const err = await response.json().catch(() => ({}));
                alert(`Error updating status: ${err.message || 'Unknown error'}`);
                setReviewModal(prev => ({ ...prev, submitting: false }));
            }
        } catch (error) {
            console.error("Error updating status:", error);
            setReviewModal(prev => ({ ...prev, submitting: false }));
        }
    };

    const getEmployeeStatus = (empId: string) => {
        const emp = employees.find(e => e.id === empId || e.employeeId === empId);
        return emp?.status || 'Active';
    };

    const isRequestFromActiveEmployee = (perm: PermissionRequest) => {
        if (!isManagement) return true;
        const status = getEmployeeStatus(perm.employeeId);
        return status !== 'Inactive' && status !== 'Suspended';
    };

    const pendingRequests = Array.isArray(permissions)
        ? permissions.filter(p => normalizeStatus(p.status) === 'Pending' && isRequestFromActiveEmployee(p)).length
        : 0;
    const approvedRequests = Array.isArray(permissions)
        ? permissions.filter(p => normalizeStatus(p.status) === 'Approved').length
        : 0;
    const rejectedRequests = Array.isArray(permissions)
        ? permissions.filter(p => normalizeStatus(p.status) === 'Rejected').length
        : 0;

    const filteredPermissions = (statusFilter === 'All'
        ? (includeInactive ? permissions : permissions.filter(isRequestFromActiveEmployee))
        : (Array.isArray(permissions) ? permissions.filter(p => {
            const norm = normalizeStatus(p.status);
            if (norm !== statusFilter) return false;
            if (statusFilter === 'Pending' && !includeInactive && !isRequestFromActiveEmployee(p)) return false;
            return true;
        }) : [])
    ).filter(p => {
        const empName = p.employeeName || '';
        const reqReason = p.reason || '';
        const remarks = p.adminRemarks || '';
        const q = searchQuery.toLowerCase();
        return empName.toLowerCase().includes(q) ||
            reqReason.toLowerCase().includes(q) ||
            remarks.toLowerCase().includes(q);
    });

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6 mb-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-black text-brand-text tracking-tight">
                        {isManagement ? 'Permissions' : 'My Permission Requests'}
                    </h1>
                    <p className="text-brand-muted font-medium text-sm md:text-base leading-relaxed">
                        {isManagement
                            ? 'Manage short time-off and late arrival requests.'
                            : 'Submit short time-off requests and track approval status.'}
                    </p>
                </div>
                <div className="flex gap-4">
                    {!isApprover && (
                        <button
                            onClick={() => setShowApplyModal(true)}
                            className="bg-brand-primary text-white px-6 py-2.5 rounded-xl font-black flex items-center gap-2 transition-all hover:opacity-90 active:scale-95 shadow-lg shadow-brand-primary/20 text-xs uppercase tracking-widest"
                        >
                            <Plus className="w-4 h-4" />
                            Request Permission
                        </button>
                    )}
                </div>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-brand-surface border border-brand-border rounded-2xl p-6 shadow-sm hover:shadow-md transition-all group">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-amber-500/10 rounded-xl group-hover:bg-amber-500/20 transition-colors">
                            <Clock className="w-5 h-5 text-amber-500" />
                        </div>
                    </div>
                    <div className="text-3xl font-black text-brand-text mb-1">{pendingRequests}</div>
                    <p className="text-brand-muted font-bold uppercase text-[10px] tracking-widest">Pending Requests</p>
                </div>

                <div className="bg-brand-surface border border-brand-border rounded-2xl p-6 shadow-sm hover:shadow-md transition-all group">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-emerald-500/10 rounded-xl group-hover:bg-emerald-500/20 transition-colors">
                            <CheckCircle className="w-5 h-5 text-emerald-500" />
                        </div>
                    </div>
                    <div className="text-3xl font-black text-brand-text mb-1">{approvedRequests}</div>
                    <p className="text-brand-muted font-bold uppercase text-[10px] tracking-widest">Approved Requests</p>
                </div>

                <div className="bg-brand-surface border border-brand-border rounded-2xl p-6 shadow-sm hover:shadow-md transition-all group">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-rose-500/10 rounded-xl group-hover:bg-rose-500/20 transition-colors">
                            <XCircle className="w-5 h-5 text-rose-500" />
                        </div>
                    </div>
                    <div className="text-3xl font-black text-brand-text mb-1">{rejectedRequests}</div>
                    <p className="text-brand-muted font-bold uppercase text-[10px] tracking-widest">Rejected Requests</p>
                </div>
            </div>

            {/* Main Content Area */}
            <div className="bg-brand-surface border border-brand-border rounded-2xl overflow-hidden shadow-sm animate-in slide-in-from-bottom-8 duration-700 delay-100">
                <div className="p-4 sm:p-6 md:p-8 space-y-8">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
                        <div className="flex flex-wrap items-center gap-3">
                            <span className="text-[10px] font-black text-brand-muted uppercase tracking-widest mr-2 flex items-center gap-2">
                                <Filter className="w-3.5 h-3.5" />
                                Filter Status:
                            </span>
                            {(['All', 'Pending', 'Approved', 'Rejected'] as const).map(status => (
                                <button
                                    key={status}
                                    onClick={() => setStatusFilter(status)}
                                    className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all active:scale-90 ${statusFilter === status
                                        ? 'bg-brand-text text-brand-surface border-brand-text shadow-md'
                                        : 'bg-brand-bg text-brand-muted border-brand-border hover:border-brand-primary hover:text-brand-primary'
                                        }`}
                                >
                                    {status}
                                </button>
                            ))}
                            {isManagement && (
                                <label className="flex items-center gap-2 text-[10px] font-black uppercase text-brand-muted tracking-widest cursor-pointer ml-auto pl-2">
                                    <input
                                        type="checkbox"
                                        checked={includeInactive}
                                        onChange={(e) => setIncludeInactive(e.target.checked)}
                                        className="rounded border-brand-border text-brand-primary focus:ring-0 cursor-pointer"
                                    />
                                    Include Inactive
                                </label>
                            )}
                        </div>
                        <div className="relative w-full md:w-72">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
                            <input
                                type="text"
                                placeholder={isManagement ? "Search by name, reason, remarks..." : "Search reason or remarks..."}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full bg-brand-bg border border-brand-border rounded-xl py-2.5 pl-10 pr-4 text-brand-text placeholder-brand-muted text-xs font-medium focus:ring-2 focus:ring-brand-primary/50 outline-none transition-all shadow-sm"
                            />
                        </div>
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden lg:block bg-brand-surface border border-brand-border rounded-2xl shadow-sm overflow-x-auto no-scrollbar">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-table-header border-b border-brand-border text-[11px] font-black uppercase text-brand-muted tracking-widest">
                                    {isManagement && <th className="px-4 py-5">Employee</th>}
                                    <th className="px-4 py-5">Permission Date</th>
                                    <th className="px-4 py-5">From Time</th>
                                    <th className="px-4 py-5">To Time</th>
                                    <th className="px-4 py-5">Reason</th>
                                    <th className="px-4 py-5">Applied Date</th>
                                    <th className="px-4 py-5">Status</th>
                                    <th className="px-4 py-5">Admin Remarks</th>
                                    {isApprover && <th className="px-4 py-5 text-right">Actions</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-border">
                                {Array.isArray(filteredPermissions) && filteredPermissions.length > 0 ? filteredPermissions.map((permission) => {
                                    const statusLabel = normalizeStatus(permission.status);
                                    return (
                                    <tr key={permission._id || permission.id} className="hover:bg-brand-bg/30 transition-colors group">
                                        {isManagement && (
                                            <td className="px-4 py-6 whitespace-nowrap">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-8 h-8 rounded-full bg-brand-primary/10 flex items-center justify-center text-brand-primary">
                                                        <User className="w-4 h-4" />
                                                    </div>
                                                    <div>
                                                        <div className="text-sm font-bold text-brand-text">{permission.employeeName}</div>
                                                        <div className="text-xs text-brand-muted mt-0.5">{permission.employeeId}</div>
                                                    </div>
                                                </div>
                                            </td>
                                        )}
                                        <td className="px-4 py-6 whitespace-nowrap">
                                            <div className="flex items-center gap-2 text-sm text-brand-text font-semibold">
                                                <CalendarDays className="w-4 h-4 text-brand-muted" />
                                                {formatDisplayDate(permission.date)}
                                            </div>
                                        </td>
                                        <td className="px-4 py-6 whitespace-nowrap text-xs font-bold text-brand-text font-mono">
                                            {formatTime12Hour(permission.startTime)}
                                        </td>
                                        <td className="px-4 py-6 whitespace-nowrap text-xs font-bold text-brand-text font-mono">
                                            {formatTime12Hour(permission.endTime)}
                                        </td>
                                        <td className="px-4 py-6 max-w-[220px]">
                                            <p className="text-sm text-brand-text italic break-words">"{permission.reason}"</p>
                                        </td>
                                        <td className="px-4 py-6 whitespace-nowrap text-xs font-semibold text-brand-muted">
                                            {formatDisplayDate(permission.createdAt)}
                                        </td>
                                        <td className="px-4 py-6 whitespace-nowrap">
                                            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-[10px] font-black uppercase tracking-wider border ${
                                                statusLabel === 'Approved' ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' :
                                                statusLabel === 'Rejected' ? 'bg-rose-500/10 text-rose-500 border-rose-500/20' :
                                                'bg-amber-500/10 text-amber-500 border-amber-500/20'
                                            }`}>
                                                {statusLabel === 'Approved' && <CheckCircle className="w-3 h-3" />}
                                                {statusLabel === 'Rejected' && <XCircle className="w-3 h-3" />}
                                                {statusLabel === 'Pending' && <Clock className="w-3 h-3" />}
                                                {statusLabel}
                                            </span>
                                        </td>
                                        <td className="px-4 py-6 max-w-[200px]">
                                            {permission.adminRemarks ? (
                                                <div className="flex items-start gap-1.5 text-xs text-brand-text">
                                                    <MessageSquare className="w-3.5 h-3.5 text-brand-primary shrink-0 mt-0.5" />
                                                    <span className="break-words">{permission.adminRemarks}</span>
                                                </div>
                                            ) : (
                                                <span className="text-xs text-brand-muted italic">—</span>
                                            )}
                                        </td>
                                        {isApprover && (
                                            <td className="px-4 py-6 whitespace-nowrap text-right">
                                                {statusLabel === 'Pending' && (
                                                    <div className="flex justify-end gap-2">
                                                        <button
                                                            onClick={() => openReviewModal(permission, 'Approved')}
                                                            className="flex items-center gap-2 px-3 py-2 bg-emerald-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:bg-emerald-600 active:scale-95 shadow-lg shadow-emerald-500/20"
                                                            title="Approve"
                                                        >
                                                            <CheckCircle className="w-4 h-4" />
                                                            Approve
                                                        </button>
                                                        <button
                                                            onClick={() => openReviewModal(permission, 'Rejected')}
                                                            className="flex items-center gap-2 px-3 py-2 bg-rose-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:bg-rose-600 active:scale-95 shadow-lg shadow-rose-500/20"
                                                            title="Reject"
                                                        >
                                                            <XCircle className="w-4 h-4" />
                                                            Reject
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                    );
                                }) : (
                                    <tr>
                                        <td colSpan={isApprover ? 9 : isManagement ? 8 : 7} className="px-6 py-12 text-center text-brand-muted text-sm font-medium">
                                            No permission requests found.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Mobile Card View */}
                    <div className="lg:hidden space-y-4">
                        {Array.isArray(filteredPermissions) && filteredPermissions.length > 0 ? filteredPermissions.map((permission) => {
                            const statusLabel = normalizeStatus(permission.status);
                            return (
                                <div key={permission._id || permission.id} className="bg-brand-bg/50 border border-brand-border rounded-2xl p-5 space-y-4">
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            {isManagement && (
                                                <div className="text-sm font-black text-brand-text mb-0.5">
                                                    {permission.employeeName} <span className="text-[10px] text-brand-muted font-bold">({permission.employeeId})</span>
                                                </div>
                                            )}
                                            <div className="flex items-center gap-2 text-xs font-bold text-brand-text">
                                                <CalendarDays className="w-3.5 h-3.5 text-brand-primary" />
                                                {formatDisplayDate(permission.date)}
                                            </div>
                                            <div className="text-[11px] font-mono text-brand-muted mt-1">
                                                {formatTime12Hour(permission.startTime)} – {formatTime12Hour(permission.endTime)}
                                            </div>
                                        </div>
                                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border shrink-0 ${
                                            statusLabel === 'Approved' ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' :
                                            statusLabel === 'Rejected' ? 'bg-rose-500/10 text-rose-500 border-rose-500/20' :
                                            'bg-amber-500/10 text-amber-500 border-amber-500/20'
                                        }`}>
                                            {statusLabel}
                                        </span>
                                    </div>

                                    <div className="space-y-2 py-3 border-y border-brand-border border-dashed text-xs">
                                        <div>
                                            <span className="text-[10px] font-black uppercase tracking-widest text-brand-muted block">Reason</span>
                                            <p className="text-brand-text italic mt-0.5">"{permission.reason}"</p>
                                        </div>
                                        <div className="flex justify-between items-center pt-1">
                                            <span className="text-[10px] font-black uppercase tracking-widest text-brand-muted">Applied Date</span>
                                            <span className="text-brand-text font-semibold">{formatDisplayDate(permission.createdAt)}</span>
                                        </div>
                                        {permission.adminRemarks && (
                                            <div className="pt-1">
                                                <span className="text-[10px] font-black uppercase tracking-widest text-brand-muted block">Admin Remarks</span>
                                                <p className="text-brand-text font-medium mt-0.5">{permission.adminRemarks}</p>
                                            </div>
                                        )}
                                    </div>

                                    {isApprover && statusLabel === 'Pending' && (
                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => openReviewModal(permission, 'Approved')}
                                                className="flex-1 bg-emerald-500 text-white py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5"
                                            >
                                                <CheckCircle className="w-4 h-4" /> Approve
                                            </button>
                                            <button
                                                onClick={() => openReviewModal(permission, 'Rejected')}
                                                className="flex-1 bg-rose-500 text-white py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5"
                                            >
                                                <XCircle className="w-4 h-4" /> Reject
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        }) : (
                            <div className="py-10 text-center text-brand-muted text-sm font-medium">
                                No permission requests found.
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Apply Permission Modal */}
            {showApplyModal && (
                <div className="fixed inset-0 bg-brand-bg/95 backdrop-blur-2xl flex items-center justify-center z-[100] p-4 animate-in fade-in duration-300">
                    <div className="bg-brand-surface border border-brand-border rounded-[2.5rem] w-full max-w-xl p-5 md:p-8 shadow-[0_32px_128px_rgba(0,0,0,0.4)] relative group/modal max-h-[90vh] overflow-y-auto no-scrollbar">
                        <div className="flex justify-between items-center mb-6">
                            <div>
                                <h2 className="text-2xl font-black text-brand-text tracking-tighter uppercase">Request Permission</h2>
                                <p className="text-brand-muted text-[10px] font-black uppercase tracking-[0.2em]">Short Time-Off / Late Arrival</p>
                            </div>
                            <button
                                onClick={() => setShowApplyModal(false)}
                                className="p-2 hover:bg-brand-bg rounded-xl text-brand-muted hover:text-brand-primary transition-all active:scale-90"
                            >
                                <XCircle className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleApplyPermission} className="space-y-6">
                            {isManagement && (
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Assign Employee</label>
                                    <select
                                        className="w-full bg-brand-bg border border-brand-border rounded-xl p-4 text-brand-text font-black text-sm outline-none"
                                        value={formData.employeeId}
                                        onChange={(e) => setFormData({ ...formData, employeeId: e.target.value })}
                                        required
                                    >
                                        <option value="" className="bg-brand-surface text-brand-text">Select Target Employee</option>
                                        {employees.filter(emp => emp.status !== 'Inactive' && emp.status !== 'Suspended').map(emp => (
                                            <option key={emp.id} value={emp.id} className="bg-brand-surface text-brand-text">{emp.name}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div>
                                <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Permission Date</label>
                                <input
                                    type="date"
                                    className="w-full bg-brand-bg border border-brand-border rounded-xl p-4 text-brand-text font-black text-sm outline-none"
                                    value={formData.date}
                                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                                    required
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">From Time</label>
                                    <input
                                        type="time"
                                        className="w-full bg-brand-bg border border-brand-border rounded-xl p-4 text-brand-text font-black text-sm outline-none"
                                        value={formData.startTime}
                                        onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">To Time</label>
                                    <input
                                        type="time"
                                        className="w-full bg-brand-bg border border-brand-border rounded-xl p-4 text-brand-text font-black text-sm outline-none"
                                        value={formData.endTime}
                                        onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Reason</label>
                                <textarea
                                    className="w-full bg-brand-bg border border-brand-border rounded-2xl p-4 text-brand-text font-medium text-sm outline-none resize-none min-h-[100px]"
                                    value={formData.reason}
                                    onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                                    required
                                    placeholder="Brief reason for permission..."
                                ></textarea>
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowApplyModal(false)}
                                    className="flex-1 bg-brand-bg text-brand-muted p-4 rounded-2xl font-black uppercase text-[10px] border border-brand-border"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="flex-[2] bg-brand-primary text-white p-4 rounded-2xl font-black uppercase text-[10px]"
                                >
                                    Submit Request
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Approve / Reject Permission Modal with Optional Admin Remarks */}
            {reviewModal.isOpen && reviewModal.permission && (
                <div
                    className="fixed inset-0 bg-brand-bg/90 backdrop-blur-xl flex items-center justify-center z-[110] p-4 animate-in fade-in duration-200"
                    onClick={() => !reviewModal.submitting && setReviewModal(prev => ({ ...prev, isOpen: false }))}
                >
                    <div
                        className="bg-brand-surface border border-brand-border rounded-[2rem] w-full max-w-md p-6 md:p-7 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-center mb-5 pb-4 border-b border-brand-border">
                            <div>
                                <h3 className="text-lg font-black text-brand-text uppercase tracking-tight">
                                    {reviewModal.action === 'Approved' ? 'Approve Permission' : 'Reject Permission'}
                                </h3>
                                <p className="text-[11px] font-bold text-brand-muted mt-0.5">
                                    {reviewModal.permission.employeeName} • {formatDisplayDate(reviewModal.permission.date)} ({formatTime12Hour(reviewModal.permission.startTime)} – {formatTime12Hour(reviewModal.permission.endTime)})
                                </p>
                            </div>
                            <button
                                onClick={() => !reviewModal.submitting && setReviewModal(prev => ({ ...prev, isOpen: false }))}
                                className="p-2 hover:bg-brand-bg rounded-xl text-brand-muted hover:text-brand-text"
                            >
                                <XCircle className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleConfirmStatusUpdate} className="space-y-4">
                            <div className="bg-brand-bg border border-brand-border rounded-xl p-3.5 text-xs">
                                <span className="text-[10px] font-black uppercase tracking-widest text-brand-muted block mb-1">Employee Reason</span>
                                <p className="text-brand-text italic">"{reviewModal.permission.reason}"</p>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2">
                                    Admin Remarks (Optional)
                                </label>
                                <textarea
                                    value={reviewModal.remarks}
                                    onChange={(e) => setReviewModal(prev => ({ ...prev, remarks: e.target.value }))}
                                    rows={3}
                                    placeholder="Add remarks for the employee (optional)..."
                                    className="w-full bg-brand-bg border border-brand-border rounded-xl p-3 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/30 resize-none"
                                />
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    disabled={reviewModal.submitting}
                                    onClick={() => setReviewModal(prev => ({ ...prev, isOpen: false }))}
                                    className="flex-1 bg-brand-bg text-brand-muted py-3 rounded-xl font-black uppercase text-[10px] border border-brand-border"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={reviewModal.submitting}
                                    className={`flex-[2] text-white py-3 rounded-xl font-black uppercase text-[10px] transition-all ${
                                        reviewModal.action === 'Approved'
                                            ? 'bg-emerald-500 hover:bg-emerald-600 shadow-lg shadow-emerald-500/20'
                                            : 'bg-rose-500 hover:bg-rose-600 shadow-lg shadow-rose-500/20'
                                    }`}
                                >
                                    {reviewModal.submitting
                                        ? 'Saving...'
                                        : reviewModal.action === 'Approved' ? 'Confirm Approval' : 'Confirm Rejection'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Permissions;
