import { useState, useEffect } from 'react';
import {
    Calendar as CalendarIcon,
    CheckCircle,
    Clock,
    XCircle,
    Filter,
    Users,
    ChevronRight,
    Search,
    Plus,
    AlertTriangle,
    Eye
} from 'lucide-react';
import { cn } from '../../utils/cn';
import api from '../../api';
import { sortLeavesNewestFirst, formatLeaveTypeLabel, isEmergencyLeave } from '../../utils/sortLeaves';

interface LeaveRequest {
    _id?: string;
    id: string;
    employeeId: string;
    name?: string;
    employeeName?: string;
    type: string;
    isEmergency?: boolean;
    startDate: string;
    endDate: string;
    reason?: string;
    status: 'Pending' | 'Approved' | 'Rejected';
    appliedOn: string;
    createdAt?: string;
}

interface Employee {
    id: string;
    name: string;
    department: string;
    status?: string;
    leaveBalance?: {
        sick: number;
        casual: number;
        paid: number;
        wfh: number;
    };
}

const Leaves = () => {
    const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [showApplyModal, setShowApplyModal] = useState(false);
    const [includeInactive, setIncludeInactive] = useState(false);
    const [emergencyOnly, setEmergencyOnly] = useState(false);
    const [selectedLeave, setSelectedLeave] = useState<LeaveRequest | null>(null);

    const [activeTab, setActiveTab] = useState<'dashboard' | 'requests' | 'balances'>(() => {
        const storedUser = localStorage.getItem('user');
        if (storedUser) {
            const parsedUser = JSON.parse(storedUser);
            if (parsedUser.role?.toLowerCase().includes('admin') || parsedUser.role?.toLowerCase() === 'hr') return 'requests';
        }
        return 'dashboard';
    });

    // Filter State
    const [statusFilter, setStatusFilter] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');

    // New Leave Form
    const [formData, setFormData] = useState({
        employeeId: '',
        type: 'Sick Leave',
        isEmergency: false,
        startDate: '',
        endDate: '',
        reason: ''
    });

    const [user] = useState<any>(() => {
        const stored = localStorage.getItem('user');
        return stored ? JSON.parse(stored) : null;
    });

    const isAdmin = user?.role?.toLowerCase().includes('admin') || user?.role?.toLowerCase() === 'hr';

    const fetchData = async () => {
        try {
            const [leavesRes, empRes] = await Promise.all([
                api.get('/api/leaves'),
                api.get('/api/employees')
            ]);

            setLeaves(sortLeavesNewestFirst(await leavesRes.json()));
            setEmployees(await empRes.json());
        } catch (error) {
            console.error("Error fetching data:", error);
        }
    };

    useEffect(() => {
        if (user) {
            // Pre-fill for non-super-admin (employees and sub-admins requesting for themselves)
            if (user?.role?.toLowerCase() !== 'admin') {
                setFormData((prev: any) => ({ ...prev, employeeId: user.id }));
            }
        }
        fetchData();
    }, [user]);

    const handleApplyLeave = async (e: React.FormEvent) => {
        e.preventDefault();

        // If user is employee or subadmin requesting for themselves, ensure ID is theirs
        const isSuperAdmin = user?.role?.toLowerCase() === 'admin';
        const targetEmployeeId = isSuperAdmin ? formData.employeeId : user.id;

        const emp = employees.find(e => e.id === targetEmployeeId);
        if (!emp) {
            alert("Error: Employee records not loaded or you do not have an active profile.");
            return;
        }

        try {
            const isEmergencyEligible =
                formData.type.toLowerCase().includes('sick') ||
                formData.type.toLowerCase().includes('casual');
            const payload = {
                ...formData,
                isEmergency: isEmergencyEligible ? Boolean(formData.isEmergency) : false,
                employeeId: targetEmployeeId,
                employeeName: emp.name
            };

            const response = await api.post('/api/leaves', payload);

            if (response.ok) {
                setShowApplyModal(false);
                fetchData();
                // Reset form but keep ID for non-super-admins
                setFormData({
                    employeeId: isSuperAdmin ? '' : user.id,
                    type: 'Sick Leave',
                    isEmergency: false,
                    startDate: '',
                    endDate: '',
                    reason: ''
                });
            }
        } catch (error: any) {
            console.error("Error applying for leave:", error);
            alert(`Failed to submit request: ${error.message}`);
        }
    };

    const handleStatusUpdate = async (id: string, status: 'Approved' | 'Rejected') => {
        try {
            const response = await api.put(`/api/leaves/${id}`, { status });

            if (response.ok) {
                setSelectedLeave(null);
                fetchData();
            } else {
                const err = await response.json().catch(() => ({}));
                alert(err.message || "Failed to update leave status.");
            }
        } catch (error) {
            console.error("Error updating status:", error);
        }
    };

    const getEmployeeStatus = (empId: string) => {
        const emp = employees.find(e => e.id === empId || (e as any).employeeId === empId);
        return emp?.status || 'Active';
    };

    const isRequestFromActiveEmployee = (leave: LeaveRequest) => {
        const status = getEmployeeStatus(leave.employeeId);
        return status !== 'Inactive' && status !== 'Suspended';
    };

    // Filter leaves based on user role
    const visibleLeaves = isAdmin
        ? (Array.isArray(leaves) ? leaves : [])
        : (Array.isArray(leaves) ? leaves.filter((l: LeaveRequest) => l.employeeId === user?.id) : []);

    // Derived Data
    const pendingRequests = Array.isArray(visibleLeaves)
        ? visibleLeaves.filter((l: LeaveRequest) => l.status === 'Pending' && isRequestFromActiveEmployee(l)).length
        : 0;
    const approvedToday = Array.isArray(visibleLeaves) ? visibleLeaves.filter((l: LeaveRequest) => l.status === 'Approved' &&
        new Date(l.startDate) <= new Date() && new Date(l.endDate) >= new Date()).length : 0;

    const filteredLeaves = (statusFilter === 'All'
        ? (includeInactive ? visibleLeaves : visibleLeaves.filter(isRequestFromActiveEmployee))
        : (Array.isArray(visibleLeaves) ? visibleLeaves.filter((l: LeaveRequest) => {
            if (l.status !== statusFilter) return false;
            if (statusFilter === 'Pending' && !includeInactive && !isRequestFromActiveEmployee(l)) return false;
            return true;
        }) : [])
    ).filter((l: LeaveRequest) => {
        if (emergencyOnly && !isEmergencyLeave(l)) return false;
        const empName = l.employeeName || l.name || '';
        const reqReason = l.reason || '';
        const typeText = formatLeaveTypeLabel(l.type);
        const query = searchQuery.toLowerCase();
        return empName.toLowerCase().includes(query) ||
            reqReason.toLowerCase().includes(query) ||
            typeText.toLowerCase().includes(query) ||
            (isEmergencyLeave(l) && 'emergency'.includes(query));
    });

    const activeEmployees = (Array.isArray(employees) ? employees : []).filter(e => e.status !== 'Inactive' && e.status !== 'Suspended');
    const visibleEmployees = isAdmin
        ? activeEmployees
        : activeEmployees.filter((e: Employee) => e.id === user?.id);

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6 mb-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-black text-brand-text tracking-tight">Leave Management</h1>
                    <p className="text-brand-muted font-medium text-sm md:text-base leading-relaxed">Coordinate time off, monitor presence, and manage balances.</p>
                </div>
                {(!isAdmin || user?.role?.toLowerCase() === 'subadmin') && (
                    <div className="flex gap-4">
                        <button
                            onClick={() => setShowApplyModal(true)}
                            className="bg-brand-primary text-white px-6 py-2.5 rounded-xl font-black flex items-center gap-2 transition-all hover:opacity-90 active:scale-95 shadow-lg shadow-brand-primary/20 text-xs uppercase tracking-widest"
                        >
                            <Plus className="w-4 h-4" />
                            Request Leave
                        </button>
                    </div>
                )}
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-brand-surface border border-brand-border rounded-2xl p-6 shadow-sm hover:shadow-md transition-all group">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-brand-primary/10 rounded-xl group-hover:bg-brand-primary/20 transition-colors">
                            <Clock className="w-5 h-5 text-brand-primary" />
                        </div>
                        {isAdmin && <span className="text-status-approved text-[10px] font-black uppercase tracking-widest bg-status-approved/10 px-2 py-0.5 rounded-full border border-status-approved/20">Active</span>}
                    </div>
                    <div className="text-3xl font-black text-brand-text mb-1">{pendingRequests}</div>
                    <p className="text-brand-muted font-bold uppercase text-[10px] tracking-widest">Pending Requests</p>
                </div>

                <div className="bg-brand-surface border border-brand-border rounded-2xl p-6 shadow-sm hover:shadow-md transition-all group">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-brand-primary/10 rounded-xl group-hover:bg-brand-primary/20 transition-colors">
                            <Users className="w-5 h-5 text-brand-primary" />
                        </div>
                    </div>
                    <div className="text-3xl font-black text-brand-text mb-1">{approvedToday}</div>
                    <p className="text-brand-muted font-bold uppercase text-[10px] tracking-widest">On Leave Today</p>
                </div>

                <div className="bg-brand-surface border border-brand-border rounded-2xl p-6 shadow-sm hover:shadow-md transition-all group">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-brand-primary/10 rounded-xl group-hover:bg-brand-primary/20 transition-colors">
                            <CalendarIcon className="w-5 h-5 text-brand-primary" />
                        </div>
                    </div>
                    <div className="text-3xl font-black text-brand-text mb-1 uppercase text-sm tracking-tighter">
                        {new Date().toLocaleString('default', { month: 'long', year: 'numeric' })}
                    </div>
                    <p className="text-brand-muted font-bold uppercase text-[10px] tracking-widest">Current Period</p>
                </div>
            </div>

            {/* Main Content Area */}
            <div className="bg-brand-surface border border-brand-border rounded-2xl overflow-hidden shadow-sm animate-in slide-in-from-bottom-8 duration-700 delay-100">
                {!isAdmin && (
                    <div className="border-b border-brand-border p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-table-header">
                        <div className="flex bg-brand-bg p-1 rounded-xl border border-brand-border shadow-sm">
                            {['dashboard', 'requests', 'balances'].map((tab) => (
                                <button
                                    key={tab}
                                    onClick={() => setActiveTab(tab as any)}
                                    className={cn(
                                        "px-6 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all",
                                        activeTab === tab
                                            ? "bg-brand-primary text-white shadow-md shadow-brand-primary/20"
                                            : "text-brand-muted hover:text-brand-text hover:bg-brand-bg"
                                    )}
                                >
                                    {tab === 'dashboard' ? 'Overview' : tab === 'requests' ? 'Requests' : 'Balances'}
                                </button>
                            ))}
                        </div>

                        <div className="relative flex-1 md:w-64">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
                            <input
                                type="text"
                                placeholder="Search records..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full bg-brand-bg border border-brand-border rounded-xl py-2 pl-10 pr-4 text-brand-text placeholder-brand-muted text-sm font-medium focus:ring-2 focus:ring-brand-primary/50 outline-none transition-all"
                            />
                        </div>
                    </div>
                )}

                <div className="p-4 sm:p-6 md:p-8 space-y-8 sm:space-y-12">
                    {(isAdmin || activeTab === 'requests') && (
                        <div className="animate-in fade-in slide-in-from-right-4 duration-300">
                            {isAdmin && (
                                <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 mb-8">
                                    <div>
                                        <h2 className="text-xl font-black text-brand-text uppercase tracking-tight">Recent Leave Requests</h2>
                                        <p className="text-brand-muted text-[10px] font-bold uppercase tracking-widest mt-1">Review and manage pending employee applications.</p>
                                    </div>
                                    <div className="relative w-full md:w-72">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-muted" />
                                        <input
                                            type="text"
                                            placeholder="Search by name or reason..."
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            className="w-full bg-brand-bg border border-brand-border rounded-xl py-2.5 pl-10 pr-4 text-brand-text placeholder-brand-muted text-xs font-medium focus:ring-2 focus:ring-brand-primary/50 outline-none transition-all shadow-sm"
                                        />
                                    </div>
                                </div>
                            )}
                            {/* Filters */}
                            <div className="flex flex-wrap items-center gap-3 mb-8">
                                <span className="text-[10px] font-black text-brand-muted uppercase tracking-widest mr-2 flex items-center gap-2">
                                    <Filter className="w-3.5 h-3.5" />
                                    Filter Status:
                                </span>
                                {['All', 'Pending', 'Approved', 'Rejected'].map(status => (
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
                                <button
                                    type="button"
                                    onClick={() => setEmergencyOnly(prev => !prev)}
                                    className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border flex items-center gap-1.5 transition-all active:scale-90 ${emergencyOnly
                                        ? 'bg-rose-500 text-white border-rose-500 shadow-md shadow-rose-500/20'
                                        : 'bg-rose-500/10 text-rose-600 border-rose-500/20 hover:bg-rose-500/20'
                                        }`}
                                >
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    Emergency Only
                                </button>
                                {isAdmin && (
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

                            {/* Content Table */}
                            {/* Content Table - Desktop */}
                            <div className="hidden lg:block bg-brand-surface border border-brand-border rounded-2xl shadow-sm overflow-x-auto no-scrollbar">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-table-header border-b border-brand-border text-[11px] font-black uppercase text-brand-muted tracking-widest">
                                            <th className="px-4 py-5">Employee</th>
                                            <th className="px-4 py-5">Type</th>
                                            <th className="px-4 py-5">Duration</th>
                                            <th className="px-4 py-5">Reason</th>
                                            <th className="px-4 py-5">Status</th>
                                            <th className="px-4 py-5 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-brand-border">
                                        {Array.isArray(filteredLeaves) && filteredLeaves.map((leave) => {
                                            const displayType = formatLeaveTypeLabel(leave.type);
                                            const emergency = isEmergencyLeave(leave);
                                            return (
                                            <tr key={leave.id} className="hover:bg-brand-bg/30 transition-colors group">
                                                <td className="px-4 py-6 whitespace-nowrap">
                                                    <div className="text-brand-text font-black text-sm">{leave.employeeName || leave.name || 'Unknown'}</div>
                                                    <div className="text-brand-muted text-[10px] font-bold uppercase tracking-widest mt-1 italic">Applied: {leave.appliedOn}</div>
                                                </td>
                                                <td className="px-4 py-6 whitespace-nowrap">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className={`px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-sm border ${displayType.toLowerCase().includes('sick') ? 'bg-rose-500/10 text-rose-600 border-rose-500/20' :
                                                            displayType.toLowerCase().includes('casual') ? 'bg-indigo-500/10 text-indigo-600 border-indigo-500/20' :
                                                                'bg-amber-500/10 text-amber-600 border-amber-500/20'
                                                            }`}>
                                                            {displayType}
                                                        </span>
                                                        {emergency && (
                                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-widest bg-rose-500 text-white shadow-sm shadow-rose-500/20">
                                                                <AlertTriangle className="w-3 h-3" />
                                                                Emergency
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-6 whitespace-nowrap text-brand-text font-black text-[10px]">
                                                    <div className="flex items-center gap-1">
                                                        <CalendarIcon className="w-3.5 h-3.5 text-brand-muted" />
                                                        {leave.startDate} <ChevronRight className="w-3 h-3 text-brand-muted opacity-50" /> {leave.endDate}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-6 text-brand-muted font-medium text-xs max-w-[150px] truncate italic" title={leave.reason}>
                                                    "{leave.reason}"
                                                </td>
                                                <td className="px-4 py-6 whitespace-nowrap">
                                                    <span className={`inline-flex items-center gap-2 text-[9px] font-black uppercase tracking-widest px-3 py-1.5 rounded-2xl border ${leave.status === 'Approved' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' :
                                                        leave.status === 'Rejected' ? 'bg-rose-500/10 text-rose-600 border-rose-500/20' :
                                                            'bg-amber-500/10 text-amber-600 border-amber-500/20'
                                                        }`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${leave.status === 'Approved' ? 'bg-emerald-500' :
                                                            leave.status === 'Rejected' ? 'bg-rose-500' :
                                                                'bg-amber-500'
                                                            }`}></span>
                                                        {leave.status === 'Pending' ? 'Pending Approval' : leave.status}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-6 whitespace-nowrap text-right">
                                                    <div className="flex justify-end gap-2">
                                                        <button
                                                            onClick={() => setSelectedLeave(leave)}
                                                            className="flex items-center gap-1.5 px-3 py-2 bg-brand-bg border border-brand-border text-brand-text rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:border-brand-primary hover:text-brand-primary active:scale-95"
                                                            title="View Request Details"
                                                        >
                                                            <Eye className="w-3.5 h-3.5" />
                                                            Details
                                                        </button>
                                                        {isAdmin && leave.status === 'Pending' && leave.employeeId !== user?.id && (
                                                            <>
                                                                <button
                                                                    onClick={() => handleStatusUpdate(leave.id, 'Approved')}
                                                                    className="flex items-center gap-2 px-3 py-2 bg-emerald-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:bg-emerald-600 active:scale-95 shadow-lg shadow-emerald-500/20"
                                                                    title="Approve"
                                                                >
                                                                    <CheckCircle className="w-4 h-4" />
                                                                    Approve
                                                                </button>
                                                                <button
                                                                    onClick={() => handleStatusUpdate(leave.id, 'Rejected')}
                                                                    className="flex items-center gap-2 px-3 py-2 bg-rose-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all hover:bg-rose-600 active:scale-95 shadow-lg shadow-rose-500/20"
                                                                    title="Reject"
                                                                >
                                                                    <XCircle className="w-4 h-4" />
                                                                    Reject
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Content Cards - Mobile */}
                            <div className="lg:hidden space-y-4">
                                {Array.isArray(filteredLeaves) && filteredLeaves.map((leave) => {
                                    const displayType = formatLeaveTypeLabel(leave.type);
                                    const emergency = isEmergencyLeave(leave);
                                    return (
                                    <div key={leave.id} className="bg-brand-surface border border-brand-border rounded-2xl p-5 shadow-sm">
                                        <div className="flex items-center justify-between gap-2 mb-4">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="w-10 h-10 rounded-xl bg-brand-primary-light flex items-center justify-center text-brand-primary font-black shadow-sm shrink-0">
                                                    {(leave.employeeName || leave.name || 'U').charAt(0)}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="text-brand-text font-black text-sm truncate">{leave.employeeName || leave.name || 'Unknown'}</div>
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                                        <span className="text-brand-muted text-[10px] font-bold uppercase tracking-widest">{displayType}</span>
                                                        {emergency && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest bg-rose-500 text-white">
                                                                <AlertTriangle className="w-2.5 h-2.5" />
                                                                Emergency
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className={cn(
                                                "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border shrink-0",
                                                leave.status === 'Approved' ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" :
                                                    leave.status === 'Rejected' ? "bg-rose-500/10 text-rose-600 border-rose-500/20" :
                                                        "bg-amber-500/10 text-amber-600 border-amber-500/20"
                                            )}>
                                                {leave.status === 'Pending' ? 'Pending Approval' : leave.status}
                                            </div>
                                        </div>

                                        <div className="space-y-4 py-4 border-y border-brand-border border-dashed">
                                            <div className="flex justify-between items-center">
                                                <span className="text-[10px] text-brand-muted uppercase font-black tracking-widest">Period</span>
                                                <div className="text-brand-text font-bold text-[11px] text-right">
                                                    {leave.startDate} <ChevronRight className="inline-block w-3 h-3 mx-1" /> {leave.endDate}
                                                </div>
                                            </div>
                                            <div className="flex justify-between items-start gap-4">
                                                <span className="text-[10px] text-brand-muted uppercase font-black tracking-widest shrink-0">Reason</span>
                                                <span className="text-brand-text font-medium text-[11px] text-right italic">"{leave.reason}"</span>
                                            </div>
                                        </div>

                                        <div className="flex gap-2 mt-5">
                                            <button
                                                onClick={() => setSelectedLeave(leave)}
                                                className="flex-1 bg-brand-bg border border-brand-border text-brand-text py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 active:scale-95 transition-all"
                                            >
                                                <Eye className="w-4 h-4" /> Details
                                            </button>
                                            {isAdmin && leave.status === 'Pending' && leave.employeeId !== user?.id && (
                                                <>
                                                    <button
                                                        onClick={() => handleStatusUpdate(leave.id, 'Approved')}
                                                        className="flex-1 bg-emerald-500 text-white py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 active:scale-95 transition-all"
                                                    >
                                                        <CheckCircle className="w-4 h-4" /> Approve
                                                    </button>
                                                    <button
                                                        onClick={() => handleStatusUpdate(leave.id, 'Rejected')}
                                                        className="flex-1 bg-rose-500 text-white py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20 active:scale-95 transition-all"
                                                    >
                                                        <XCircle className="w-4 h-4" /> Reject
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {(isAdmin || activeTab === 'balances') && (
                        <div className={cn("animate-in fade-in slide-in-from-right-4 duration-300", isAdmin && "mt-12 pt-12 border-t border-brand-border border-dashed")}>
                            {isAdmin && (
                                <div className="mb-6">
                                    <h2 className="text-xl font-black text-brand-text uppercase tracking-tight">Employee Leave Balances</h2>
                                    <p className="text-brand-muted text-[10px] font-bold uppercase tracking-widest mt-1">Summary of remaining leave entitlements across the organization.</p>
                                </div>
                            )}
                            <div className="bg-brand-surface border border-brand-border rounded-2xl shadow-sm overflow-x-auto no-scrollbar">
                                <table className="w-full text-left border-collapse">
                                    <thead className="bg-brand-bg/50">
                                        <tr>
                                            <th className="px-4 py-5 text-left text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Employee</th>
                                            <th className="px-4 py-5 text-center text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Medical</th>
                                            <th className="px-4 py-5 text-center text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Personal</th>
                                            <th className="px-4 py-5 text-center text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Privilege</th>
                                            <th className="px-4 py-5 text-center text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Remote (WFH)</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-brand-border">
                                        {Array.isArray(visibleEmployees) && visibleEmployees.map((emp) => (
                                            <tr key={emp.id} className="hover:bg-brand-bg/30 transition-colors">
                                                <td className="px-4 py-6 whitespace-nowrap">
                                                    <div className="text-brand-text font-black text-sm">{emp.name}</div>
                                                    <div className="text-brand-muted text-[10px] font-bold uppercase tracking-widest mt-1 italic">{emp.department}</div>
                                                </td>
                                                <td className="px-4 py-6 text-center">
                                                    <span className="bg-rose-500/10 text-rose-600 px-4 py-1.5 rounded-xl font-black text-sm">{emp.leaveBalance?.sick ?? 12}</span>
                                                </td>
                                                <td className="px-4 py-6 text-center">
                                                    <span className="bg-indigo-500/10 text-indigo-600 px-4 py-1.5 rounded-xl font-black text-sm">{emp.leaveBalance?.casual ?? 12}</span>
                                                </td>
                                                <td className="px-4 py-6 text-center">
                                                    <span className="bg-emerald-500/10 text-emerald-600 px-4 py-1.5 rounded-xl font-black text-sm">{emp.leaveBalance?.paid ?? 15}</span>
                                                </td>
                                                <td className="px-4 py-6 text-center">
                                                    <span className="bg-amber-500/10 text-amber-600 px-4 py-1.5 rounded-xl font-black text-sm">{emp.leaveBalance?.wfh ?? 10}</span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Premium Apply Leave Modal */}
            {showApplyModal && (
                <div className="fixed inset-0 bg-brand-bg/95 backdrop-blur-2xl flex items-center justify-center z-[100] p-4 animate-in fade-in duration-300">
                    <div className="bg-brand-surface border border-brand-border rounded-[2.5rem] w-full max-w-xl p-5 md:p-8 shadow-[0_32px_128px_rgba(0,0,0,0.4)] relative group/modal max-h-[90vh] overflow-y-auto no-scrollbar">
                        <div className="absolute top-0 right-0 w-64 h-64 bg-brand-primary/5 rounded-full blur-3xl -mr-32 -mt-32 pointer-events-none"></div>

                        <div className="flex justify-between items-center mb-6">
                            <div>
                                <h2 className="text-2xl font-black text-brand-text tracking-tighter uppercase">Request Leave</h2>
                                <p className="text-brand-muted text-[10px] font-black uppercase tracking-[0.2em]">Professional Time-Off Application</p>
                            </div>
                            <button
                                onClick={() => setShowApplyModal(false)}
                                className="p-2 hover:bg-brand-bg rounded-xl text-brand-muted hover:text-brand-primary transition-all active:scale-90"
                                title="Dismiss"
                            >
                                <XCircle className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleApplyLeave} className="p-2 space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Assign Employee</label>
                                    {user?.role?.toLowerCase() === 'admin' ? (
                                        <div className="custom-select-container">
                                            <select
                                                className="w-full bg-brand-bg border border-brand-border rounded-xl p-4 text-brand-text font-black text-sm focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary outline-none transition-all shadow-inner cursor-pointer appearance-none"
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
                                    ) : (
                                        <div className="w-full bg-brand-bg border border-brand-border rounded-xl p-4 text-brand-muted font-bold text-sm italic shadow-inner">
                                            {user?.name}
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Type of Leave</label>
                                    <div className="custom-select-container">
                                        <select
                                            className="w-full bg-brand-bg border border-brand-border rounded-xl p-4 text-brand-text font-black text-sm focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary outline-none transition-all shadow-inner cursor-pointer appearance-none"
                                            value={formData.type}
                                            onChange={(e) => {
                                                const nextType = e.target.value;
                                                const supportsEmergency = nextType.toLowerCase().includes('sick') || nextType.toLowerCase().includes('casual');
                                                setFormData({
                                                    ...formData,
                                                    type: nextType,
                                                    isEmergency: supportsEmergency ? formData.isEmergency : false
                                                });
                                            }}
                                            required
                                        >
                                            <option value="Sick Leave" className="bg-brand-surface text-brand-text">Sick Leave</option>
                                            <option value="Casual Leave" className="bg-brand-surface text-brand-text">Casual Leave</option>
                                            <option value="Vacation" className="bg-brand-surface text-brand-text">Vacation</option>
                                        </select>
                                    </div>
                                </div>
                            </div>

                            {(formData.type === 'Sick Leave' || formData.type === 'Casual Leave') && (
                                <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4 transition-all">
                                    <label className="flex items-start gap-3 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={formData.isEmergency}
                                            onChange={(e) => setFormData({ ...formData, isEmergency: e.target.checked })}
                                            className="mt-1 h-4 w-4 rounded border-rose-500/40 text-rose-600 focus:ring-rose-500/30 cursor-pointer accent-rose-600"
                                        />
                                        <div className="flex-1">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <span className="text-xs font-black uppercase tracking-wider text-brand-text flex items-center gap-1.5">
                                                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                                                    Mark as Emergency
                                                </span>
                                                {formData.isEmergency && (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest bg-rose-500 text-white">
                                                        Emergency
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-brand-muted mt-1">
                                                Adds an <strong>Emergency</strong> classification while keeping your leave type as <strong>{formData.type}</strong>.
                                            </p>
                                        </div>
                                    </label>
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Commencement Date</label>
                                    <input
                                        type="date"
                                        className="w-full bg-brand-bg border border-brand-border rounded-xl p-4 text-brand-text font-black text-sm focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary outline-none transition-all shadow-inner"
                                        value={formData.startDate}
                                        onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Conclusion Date</label>
                                    <input
                                        type="date"
                                        className="w-full bg-brand-bg border border-brand-border rounded-xl p-4 text-brand-text font-black text-sm focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary outline-none transition-all shadow-inner"
                                        value={formData.endDate}
                                        onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Detailed Reason</label>
                                <textarea
                                    className="w-full bg-brand-bg border border-brand-border rounded-2xl p-4 text-brand-text font-medium text-sm placeholder-brand-muted focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary outline-none transition-all shadow-inner italic min-h-[100px] resize-none"
                                    value={formData.reason}
                                    onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                                    required
                                    placeholder="Please provide a valid justification for this request..."
                                ></textarea>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowApplyModal(false)}
                                    className="flex-1 bg-brand-bg text-brand-muted p-4 rounded-2xl font-black uppercase tracking-widest text-[10px] border border-brand-border hover:bg-brand-surface hover:text-brand-text transition-all active:scale-95"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="flex-[2] bg-brand-primary text-white p-4 rounded-2xl font-black flex items-center justify-center gap-3 hover:scale-[1.02] active:scale-[0.98] transition-all shadow-xl shadow-brand-primary/30 border-t border-white/20 uppercase tracking-[0.2em] text-[10px]"
                                >
                                    Submit Request
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Leave Request Details & Approval Modal */}
            {selectedLeave && (
                <div
                    className="fixed inset-0 bg-brand-bg/90 backdrop-blur-xl flex items-center justify-center z-[110] p-4 animate-in fade-in duration-200"
                    onClick={() => setSelectedLeave(null)}
                >
                    <div
                        className="bg-brand-surface border border-brand-border rounded-[2.5rem] w-full max-w-lg p-6 md:p-8 shadow-2xl relative max-h-[90vh] overflow-y-auto no-scrollbar"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-start gap-4 mb-6 pb-4 border-b border-brand-border">
                            <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <h2 className="text-xl font-black text-brand-text tracking-tight uppercase">Leave Request Details</h2>
                                    {isEmergencyLeave(selectedLeave) && (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-rose-500 text-white">
                                            <AlertTriangle className="w-3 h-3" />
                                            Emergency
                                        </span>
                                    )}
                                </div>
                                <p className="text-brand-muted text-[10px] font-bold uppercase tracking-widest mt-1">
                                    Applied on {selectedLeave.appliedOn}
                                </p>
                            </div>
                            <button
                                onClick={() => setSelectedLeave(null)}
                                className="p-2 hover:bg-brand-bg rounded-xl text-brand-muted hover:text-brand-primary transition-all"
                                title="Close"
                            >
                                <XCircle className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="bg-brand-bg border border-brand-border rounded-2xl p-4">
                                    <span className="text-[10px] font-black text-brand-muted uppercase tracking-widest block mb-1">Employee</span>
                                    <span className="text-sm font-black text-brand-text">{selectedLeave.employeeName || selectedLeave.name || 'Unknown'}</span>
                                </div>
                                <div className="bg-brand-bg border border-brand-border rounded-2xl p-4">
                                    <span className="text-[10px] font-black text-brand-muted uppercase tracking-widest block mb-1">Status</span>
                                    <span className={cn(
                                        "inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider",
                                        selectedLeave.status === 'Approved' ? 'text-emerald-600' :
                                            selectedLeave.status === 'Rejected' ? 'text-rose-600' : 'text-amber-600'
                                    )}>
                                        {selectedLeave.status === 'Pending' ? 'Pending Approval' : selectedLeave.status}
                                    </span>
                                </div>
                                <div className="bg-brand-bg border border-brand-border rounded-2xl p-4">
                                    <span className="text-[10px] font-black text-brand-muted uppercase tracking-widest block mb-1">Leave Type</span>
                                    <span className="text-sm font-black text-brand-text">{formatLeaveTypeLabel(selectedLeave.type)}</span>
                                </div>
                                <div className="bg-brand-bg border border-brand-border rounded-2xl p-4">
                                    <span className="text-[10px] font-black text-brand-muted uppercase tracking-widest block mb-1">Request Category</span>
                                    {isEmergencyLeave(selectedLeave) ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-widest bg-rose-500 text-white">
                                            <AlertTriangle className="w-3 h-3" />
                                            Emergency
                                        </span>
                                    ) : (
                                        <span className="text-sm font-bold text-brand-text">Standard</span>
                                    )}
                                </div>
                            </div>

                            <div className="bg-brand-bg border border-brand-border rounded-2xl p-4">
                                <span className="text-[10px] font-black text-brand-muted uppercase tracking-widest block mb-1">Duration</span>
                                <span className="text-sm font-bold text-brand-text flex items-center gap-2">
                                    <CalendarIcon className="w-4 h-4 text-brand-primary" />
                                    {selectedLeave.startDate} to {selectedLeave.endDate}
                                </span>
                            </div>

                            <div className="bg-brand-bg border border-brand-border rounded-2xl p-4">
                                <span className="text-[10px] font-black text-brand-muted uppercase tracking-widest block mb-1">Reason</span>
                                <p className="text-sm font-medium text-brand-text italic leading-relaxed">"{selectedLeave.reason || '—'}"</p>
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-3 mt-6 pt-4 border-t border-brand-border">
                            <button
                                type="button"
                                onClick={() => setSelectedLeave(null)}
                                className="flex-1 bg-brand-bg text-brand-muted py-3 px-4 rounded-xl font-black uppercase tracking-widest text-[10px] border border-brand-border hover:text-brand-text transition-all"
                            >
                                Close
                            </button>
                            {isAdmin && selectedLeave.status === 'Pending' && selectedLeave.employeeId !== user?.id && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => handleStatusUpdate(selectedLeave.id, 'Approved')}
                                        className="flex-1 bg-emerald-500 text-white py-3 px-4 rounded-xl font-black uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-500/20"
                                    >
                                        <CheckCircle className="w-4 h-4" /> Approve
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleStatusUpdate(selectedLeave.id, 'Rejected')}
                                        className="flex-1 bg-rose-500 text-white py-3 px-4 rounded-xl font-black uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 hover:bg-rose-600 transition-all shadow-lg shadow-rose-500/20"
                                    >
                                        <XCircle className="w-4 h-4" /> Reject
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Leaves;
