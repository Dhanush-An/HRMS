import { useState, useEffect, useMemo } from 'react';
import api from '../../api';
import {
    Calendar,
    Plus,
    Download,
    Search,
    Users,
    FileText,
    BarChart2,
    AlertTriangle,
    Loader2,
    X
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { isEmergencyLeave } from '../../utils/sortLeaves';
import { generateMonthlyReportPDF, type MonthlyEmployeeReportRow } from '../../utils/generateMonthlyReportPDF';
import { generateDailyReportPDF, filterTasksByDateRange, type DailyReportRow } from '../../utils/generateDailyReportPDF';

interface Task {
    id: string;
    employeeId: string;
    description: string;
    date: string;
    status: 'Pending' | 'In Progress' | 'Completed';
    priority: 'Low' | 'Medium' | 'High';
    type: 'Task' | 'Work Report';
}

interface Employee {
    id: string;
    _id?: string;
    employeeId?: string;
    name: string;
    department: string;
    branchName?: string;
    branchId?: string;
    email?: string;
    username?: string;
    status?: string;
    engagementType?: string;
    trainingSalary?: number;
    salary?: {
        basic?: number;
        hra?: number;
        conveyance?: number;
        medical?: number;
        special?: number;
        other?: number;
        pf?: number;
        esi?: number;
        tax?: number;
        professionalTax?: number;
    };
}

const MONTH_OPTIONS = [
    { v: '01', l: 'January' },
    { v: '02', l: 'February' },
    { v: '03', l: 'March' },
    { v: '04', l: 'April' },
    { v: '05', l: 'May' },
    { v: '06', l: 'June' },
    { v: '07', l: 'July' },
    { v: '08', l: 'August' },
    { v: '09', l: 'September' },
    { v: '10', l: 'October' },
    { v: '11', l: 'November' },
    { v: '12', l: 'December' }
];

const matchesEmployeeRecord = (record: any, emp: Employee): boolean => {
    if (!record || !emp) return false;
    const recId = String(record.employeeId || '').trim();
    const empIds = [emp.employeeId, emp.id, emp._id]
        .filter(Boolean)
        .map(v => String(v).trim());
    if (recId && empIds.includes(recId)) return true;

    const lowerRecId = recId.toLowerCase();
    if (emp.email && lowerRecId === String(emp.email).trim().toLowerCase()) return true;
    if (emp.username && lowerRecId === String(emp.username).trim().toLowerCase()) return true;

    return false;
};

const matchesPayrollRecord = (rec: any, emp: Employee): boolean => {
    if (matchesEmployeeRecord(rec, emp)) return true;
    const recName = String(rec?.name || '').trim().toLowerCase();
    const empName = String(emp?.name || '').trim().toLowerCase();
    return Boolean(recName && empName && recName === empName);
};

const Reports = () => {
    const [activeSection, setActiveSection] = useState<'daily' | 'monthly'>('daily');
    const [monthlyTab, setMonthlyTab] = useState<'all-employees'>('all-employees');

    const [user] = useState<any>(() => {
        const stored = localStorage.getItem('user');
        return stored ? JSON.parse(stored) : null;
    });
    const isAdmin = user?.role?.toLowerCase() === 'admin';

    // Daily Task Reports state
    const [tasks, setTasks] = useState<Task[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);

    // Daily Filters
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [selectedEmployee, setSelectedEmployee] = useState('');
    const [searchQuery, setSearchQuery] = useState('');

    // Daily Date-Range PDF Download Modal
    const [showDailyPdfModal, setShowDailyPdfModal] = useState(false);
    const [dailyPdfFromDate, setDailyPdfFromDate] = useState(() => new Date().toISOString().split('T')[0]);
    const [dailyPdfToDate, setDailyPdfToDate] = useState(() => new Date().toISOString().split('T')[0]);
    const [dailyPdfEmployee, setDailyPdfEmployee] = useState('');
    const [dailyPdfTasks, setDailyPdfTasks] = useState<any[]>([]);
    const [dailyPdfLoading, setDailyPdfLoading] = useState(false);
    const [isGeneratingDailyPDF, setIsGeneratingDailyPDF] = useState(false);

    // Form
    const [formData, setFormData] = useState({
        employeeId: '',
        description: '',
        date: new Date().toISOString().split('T')[0],
        priority: 'Medium',
        status: 'Pending'
    });

    // Monthly All Employee Report state
    const [reportMonth, setReportMonth] = useState<string>(() => {
        const m = new Date().getMonth() + 1;
        return m < 10 ? `0${m}` : `${m}`;
    });
    const [reportYear, setReportYear] = useState<number>(new Date().getFullYear());
    const [monthlyBranchFilter, setMonthlyBranchFilter] = useState<string>('All');
    const [monthlySearch, setMonthlySearch] = useState('');
    const [includeInactive, setIncludeInactive] = useState(false);
    const [monthlyLoading, setMonthlyLoading] = useState(false);
    const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

    const [monthlyAttendance, setMonthlyAttendance] = useState<any[]>([]);
    const [allLeaves, setAllLeaves] = useState<any[]>([]);
    const [allPermissions, setAllPermissions] = useState<any[]>([]);
    const [allPayrolls, setAllPayrolls] = useState<any[]>([]);
    const [allMonthlyTasks, setAllMonthlyTasks] = useState<any[]>([]);

    useEffect(() => {
        fetchDailyData();
    }, [selectedEmployee]);

    useEffect(() => {
        if (activeSection === 'monthly') {
            fetchMonthlyReportData();
        }
    }, [activeSection, reportMonth, reportYear]);

    const fetchDailyData = async () => {
        setLoading(true);
        try {
            const url = `/api/tasks${selectedEmployee ? `?employeeId=${encodeURIComponent(selectedEmployee)}` : ''}`;
            const [taskRes, empRes] = await Promise.all([
                api.get(url),
                api.get('/api/employees')
            ]);

            const tasksData = taskRes.ok ? await taskRes.json() : [];
            if (Array.isArray(tasksData)) {
                tasksData.sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
            }
            setTasks(Array.isArray(tasksData) ? tasksData : []);
            const empData = empRes.ok ? await empRes.json() : [];
            setEmployees(Array.isArray(empData) ? empData : []);
        } catch (error) {
            console.error("Error fetching daily task data:", error);
        } finally {
            setLoading(false);
        }
    };

    const fetchMonthlyReportData = async () => {
        setMonthlyLoading(true);
        try {
            const ym = `${reportYear}-${reportMonth}`;
            const role = (user?.role || '').toLowerCase();
            const permUrl = role !== 'admin' && user?.branchId
                ? `/api/permissions/branch/${encodeURIComponent(user.branchId)}`
                : '/api/permissions';

            const [empRes, attRes, leavesRes, permRes, payrollRes, tasksRes] = await Promise.all([
                api.get('/api/employees'),
                api.get(`/api/attendance?date=${ym}`),
                api.get('/api/leaves'),
                api.get(permUrl),
                api.get('/api/payroll'),
                api.get('/api/tasks')
            ]);

            const [empJson, attJson, leavesJson, permJson, payrollJson, tasksJson] = await Promise.all([
                empRes.ok ? empRes.json() : [],
                attRes.ok ? attRes.json() : [],
                leavesRes.ok ? leavesRes.json() : [],
                permRes.ok ? permRes.json() : [],
                payrollRes.ok ? payrollRes.json() : [],
                tasksRes.ok ? tasksRes.json() : []
            ]);

            setEmployees(Array.isArray(empJson) ? empJson : []);
            setMonthlyAttendance(Array.isArray(attJson) ? attJson : []);
            setAllLeaves(Array.isArray(leavesJson) ? leavesJson : []);
            setAllPermissions(Array.isArray(permJson) ? permJson : []);
            setAllPayrolls(Array.isArray(payrollJson) ? payrollJson : []);
            setAllMonthlyTasks(Array.isArray(tasksJson) ? tasksJson : []);
        } catch (error) {
            console.error("Error fetching monthly report data:", error);
        } finally {
            setMonthlyLoading(false);
        }
    };

    const availableYears = useMemo(() => {
        const currentYear = new Date().getFullYear();
        const yearSet = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
        allPayrolls.forEach((p: any) => {
            if (p?.year && !Number.isNaN(Number(p.year))) {
                yearSet.add(Number(p.year));
            }
        });
        return Array.from(yearSet).sort((a, b) => b - a);
    }, [allPayrolls]);

    const branchOptions = useMemo(() => {
        const names = Array.from(
            new Set(employees.map(e => e.branchName || '').filter(Boolean))
        ).sort();
        return names;
    }, [employees]);

    const selectedMonthLabel = useMemo(
        () => MONTH_OPTIONS.find(m => m.v === reportMonth)?.l || reportMonth,
        [reportMonth]
    );

    const monthlyReportRows: MonthlyEmployeeReportRow[] = useMemo(() => {
        const ym = `${reportYear}-${reportMonth}`;
        const monthNum = parseInt(reportMonth, 10);
        const altPrefix = `${reportYear}-${monthNum}-`;
        const monthStart = `${ym}-01`;
        const lastDay = new Date(reportYear, monthNum, 0).getDate();
        const monthEnd = `${ym}-${String(lastDay).padStart(2, '0')}`;

        const matchedPayroll = allPayrolls.find((p: any) => {
            if (!p) return false;
            if (Number(p.year) !== Number(reportYear)) return false;
            const rawMonth = String(p.month || '').trim();
            return rawMonth.padStart(2, '0') === reportMonth ||
                rawMonth.toLowerCase().includes(selectedMonthLabel.toLowerCase());
        });

        const baseEmployees = employees.filter(emp => {
            if (!includeInactive && (emp.status === 'Inactive' || emp.status === 'Suspended')) {
                return false;
            }
            if (isAdmin && monthlyBranchFilter !== 'All' && (emp.branchName || '') !== monthlyBranchFilter) {
                return false;
            }
            if (monthlySearch.trim()) {
                const q = monthlySearch.toLowerCase();
                const empCode = String(emp.employeeId || emp.id || '').toLowerCase();
                const name = String(emp.name || '').toLowerCase();
                const dept = String(emp.department || '').toLowerCase();
                const branch = String(emp.branchName || '').toLowerCase();
                if (!empCode.includes(q) && !name.includes(q) && !dept.includes(q) && !branch.includes(q)) {
                    return false;
                }
            }
            return true;
        });

        return baseEmployees.map(emp => {
            const empAtt = monthlyAttendance.filter(r =>
                r?.date &&
                (String(r.date).startsWith(ym) || String(r.date).startsWith(altPrefix)) &&
                matchesEmployeeRecord(r, emp)
            );

            const presentDays = empAtt.filter(r => r.status === 'Present').length;
            const halfDays = empAtt.filter(r => r.status === 'Half Day').length;
            const lateDays = empAtt.filter(r => r.status === 'Late').length;
            const absentDays = empAtt.filter(r => r.status === 'Absent').length;
            const totalAttendanceHours = empAtt.reduce((sum, r) => sum + Number(r.workHours || 0), 0);

            const empLeaves = allLeaves.filter(l => {
                if (!matchesEmployeeRecord(l, emp)) return false;
                const start = String(l.startDate || '');
                const end = String(l.endDate || '');
                const applied = String(l.appliedOn || '');
                const overlapsMonth = Boolean(start && end && start <= monthEnd && end >= monthStart);
                return overlapsMonth || applied.startsWith(ym);
            });

            const leavesTotal = empLeaves.length;
            const leavesApproved = empLeaves.filter(l => l.status === 'Approved').length;
            const leavesPending = empLeaves.filter(l => l.status === 'Pending').length;
            const emergencyLeaves = empLeaves.filter(l => isEmergencyLeave(l)).length;

            const empPerms = allPermissions.filter(p =>
                matchesEmployeeRecord(p, emp) &&
                String(p.date || '').startsWith(ym)
            );

            const permissionsTotal = empPerms.length;
            const permissionsApproved = empPerms.filter(p => p.status === 'Approved').length;
            const permissionsPending = empPerms.filter(p => p.status === 'Pending').length;

            const empTasks = allMonthlyTasks.filter(t =>
                matchesEmployeeRecord(t, emp) &&
                String(t.date || '').startsWith(ym)
            );
            const tasksTotal = empTasks.length;
            const tasksCompleted = empTasks.filter(t => t.status === 'Completed').length;

            const sal = emp.salary || {};
            const grossEarnings =
                Number(sal.basic || 0) +
                Number(sal.hra || 0) +
                Number(sal.conveyance || 0) +
                Number(sal.medical || 0) +
                Number(sal.special || 0) +
                Number(sal.other || 0);
            const profTax = Number(sal.professionalTax ?? sal.tax ?? 0);
            const configuredDeductions = Number(sal.pf || 0) + profTax + Number(sal.esi || 0);
            const rawGross = grossEarnings > 0
                ? Math.max(0, grossEarnings - configuredDeductions)
                : (emp.engagementType === 'Training' ? Number(emp.trainingSalary || 0) : 0);

            const payrollRec = matchedPayroll?.records?.find((r: any) => matchesPayrollRecord(r, emp));

            return {
                employeeId: emp.employeeId || emp.id || '',
                name: emp.name || 'Unknown',
                department: emp.department || '-',
                branchName: emp.branchName || '-',
                status: emp.status || 'Active',
                presentDays,
                halfDays,
                lateDays,
                absentDays,
                totalAttendanceHours,
                leavesTotal,
                leavesApproved,
                leavesPending,
                emergencyLeaves,
                permissionsTotal,
                permissionsApproved,
                permissionsPending,
                configuredGross: rawGross,
                netSalary: payrollRec ? Number(payrollRec.netSalary || 0) : null,
                bonus: payrollRec ? Number(payrollRec.bonus || 0) : 0,
                deductions: payrollRec ? Number((payrollRec.pf || 0) + (payrollRec.tax || 0)) : configuredDeductions,
                payrollProcessed: Boolean(payrollRec),
                tasksCompleted,
                tasksTotal
            };
        });
    }, [
        employees,
        monthlyAttendance,
        allLeaves,
        allPermissions,
        allPayrolls,
        allMonthlyTasks,
        reportMonth,
        reportYear,
        selectedMonthLabel,
        includeInactive,
        isAdmin,
        monthlyBranchFilter,
        monthlySearch
    ]);

    const monthlySummary = useMemo(() => {
        return {
            totalEmployees: monthlyReportRows.length,
            totalPresentDays: monthlyReportRows.reduce((s, r) => s + r.presentDays + r.lateDays, 0),
            totalApprovedLeaves: monthlyReportRows.reduce((s, r) => s + r.leavesApproved, 0),
            totalEmergencyLeaves: monthlyReportRows.reduce((s, r) => s + r.emergencyLeaves, 0),
            totalApprovedPermissions: monthlyReportRows.reduce((s, r) => s + r.permissionsApproved, 0),
            totalPayrollAmount: monthlyReportRows.reduce(
                (s, r) => s + (r.netSalary !== null ? r.netSalary : r.configuredGross),
                0
            )
        };
    }, [monthlyReportRows]);

    const handleDownloadMonthlyPDF = async () => {
        if (!monthlyReportRows.length || isGeneratingPDF) return;
        setIsGeneratingPDF(true);
        try {
            const branchScope = isAdmin
                ? (monthlyBranchFilter === 'All' ? 'All Branches' : monthlyBranchFilter)
                : (user?.branchName || 'Branch Scope');
            await generateMonthlyReportPDF({
                monthLabel: selectedMonthLabel,
                year: reportYear,
                branchFilter: branchScope,
                rows: monthlyReportRows
            });
        } catch (error) {
            console.error("Failed to generate monthly PDF report:", error);
            alert("Failed to generate PDF report. Please try again.");
        } finally {
            setIsGeneratingPDF(false);
        }
    };

    const handleAddTask = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const response = await api.post('/api/tasks', { ...formData, type: 'Task' });

            if (response.ok) {
                setShowModal(false);
                fetchDailyData();
                setFormData({
                    employeeId: '',
                    description: '',
                    date: toDate || fromDate || new Date().toISOString().split('T')[0],
                    priority: 'Medium',
                    status: 'Pending'
                });
            }
        } catch (error) {
            console.error("Error adding task:", error);
        }
    };

    const visibleDailyTasks = useMemo(() => {
        const rangeFiltered = (fromDate || toDate)
            ? filterTasksByDateRange(tasks, fromDate, toDate)
            : tasks;
        const q = searchQuery.trim().toLowerCase();
        return rangeFiltered
            .filter(task =>
                !q ||
                String(task.description || '').toLowerCase().includes(q) ||
                getEmployeeName(task.employeeId).toLowerCase().includes(q)
            )
            .slice()
            .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }, [tasks, fromDate, toDate, searchQuery, employees]);

    const handleExport = () => {
        const rows = [
            ['Employee', 'Task Description', 'Date', 'Priority', 'Status'],
            ...visibleDailyTasks.map(t => [
                getEmployeeName(t.employeeId),
                t.description,
                t.date,
                t.priority,
                t.status
            ])
        ];

        const csvContent = "data:text/csv;charset=utf-8,"
            + rows.map(e => e.join(",")).join("\n");

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        const rangeSuffix = (fromDate || toDate)
            ? `${fromDate || 'start'}_to_${toDate || 'end'}`
            : 'all';
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `daily_tasks_${rangeSuffix}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    function getEmployeeName(id: string) {
        const matched = employees.find(e => e.id === id || e.employeeId === id || e._id === id);
        return matched?.name || 'Unknown';
    }

    const handleOpenDailyPdfModal = async () => {
        const todayStr = new Date().toISOString().split('T')[0];
        const defaultFrom = fromDate || `${todayStr.slice(0, 8)}01`;
        const defaultTo = toDate || fromDate || todayStr;
        setDailyPdfFromDate(defaultFrom);
        setDailyPdfToDate(defaultTo);
        setDailyPdfEmployee(selectedEmployee || '');
        setShowDailyPdfModal(true);
        setDailyPdfLoading(true);
        try {
            const res = await api.get('/api/tasks');
            const data = res.ok ? await res.json() : [];
            setDailyPdfTasks(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error loading tasks for PDF report:', error);
            setDailyPdfTasks(Array.isArray(tasks) ? tasks : []);
        } finally {
            setDailyPdfLoading(false);
        }
    };

    const applyDailyPdfPreset = (preset: 'today' | 'last7' | 'month') => {
        const now = new Date();
        const todayStr = now.toISOString().split('T')[0];
        if (preset === 'today') {
            setDailyPdfFromDate(todayStr);
            setDailyPdfToDate(todayStr);
        } else if (preset === 'last7') {
            const prev = new Date(now);
            prev.setDate(now.getDate() - 6);
            setDailyPdfFromDate(prev.toISOString().split('T')[0]);
            setDailyPdfToDate(todayStr);
        } else {
            setDailyPdfFromDate(`${todayStr.slice(0, 8)}01`);
            setDailyPdfToDate(todayStr);
        }
    };

    const dailyPdfFilteredTasks = useMemo(() => {
        if (!dailyPdfFromDate || !dailyPdfToDate || dailyPdfFromDate > dailyPdfToDate) return [];
        const selectedEmpObj = dailyPdfEmployee
            ? employees.find(e => e.id === dailyPdfEmployee || e.employeeId === dailyPdfEmployee || e._id === dailyPdfEmployee)
            : null;
        const empFiltered = dailyPdfTasks.filter((t: any) => {
            if (!dailyPdfEmployee) return true;
            if (selectedEmpObj) return matchesEmployeeRecord(t, selectedEmpObj);
            return String(t.employeeId || '') === dailyPdfEmployee;
        });
        return filterTasksByDateRange(empFiltered, dailyPdfFromDate, dailyPdfToDate);
    }, [dailyPdfTasks, dailyPdfFromDate, dailyPdfToDate, dailyPdfEmployee, employees]);

    const handleDownloadDailyRangePDF = async () => {
        if (!dailyPdfFromDate || !dailyPdfToDate || dailyPdfFromDate > dailyPdfToDate || dailyPdfFilteredTasks.length === 0) {
            return;
        }
        setIsGeneratingDailyPDF(true);
        try {
            const selectedEmpObj = dailyPdfEmployee
                ? employees.find(e => e.id === dailyPdfEmployee || e.employeeId === dailyPdfEmployee || e._id === dailyPdfEmployee)
                : null;
            const rows: DailyReportRow[] = dailyPdfFilteredTasks.map((t: any) => ({
                date: String(t.date || '').slice(0, 10),
                employeeName: getEmployeeName(t.employeeId),
                employeeId: t.employeeId || '',
                projectName: t.projectName || '-',
                type: t.type || 'Task',
                description: t.description || '-',
                priority: t.priority || 'Medium',
                status: t.status || 'Pending'
            }));

            await generateDailyReportPDF({
                title: 'Daily Task & Work Report',
                fromDate: dailyPdfFromDate,
                toDate: dailyPdfToDate,
                employeeScope: selectedEmpObj ? selectedEmpObj.name : 'All Employees',
                rows
            });
            setShowDailyPdfModal(false);
        } catch (err) {
            console.error('Failed to generate daily report PDF:', err);
            alert('Failed to generate daily report PDF.');
        } finally {
            setIsGeneratingDailyPDF(false);
        }
    };

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Header */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-4">
                <div>
                    <h1 className="text-3xl font-black text-brand-text tracking-tight">
                        {activeSection === 'daily' ? 'Daily Task Reports' : 'Monthly Reports'}
                    </h1>
                    <p className="text-brand-muted font-medium">
                        {activeSection === 'daily'
                            ? 'Track and manage employee daily activities'
                            : 'View consolidated employee attendance, leave, permission, and salary summaries.'}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-between lg:justify-end">
                    <div className="flex bg-brand-surface p-1 rounded-xl border border-brand-border shadow-sm">
                        <button
                            type="button"
                            onClick={() => setActiveSection('daily')}
                            className={cn(
                                "px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2",
                                activeSection === 'daily'
                                    ? "bg-brand-primary text-white shadow-lg shadow-brand-primary/20"
                                    : "text-brand-muted hover:text-brand-text"
                            )}
                        >
                            <FileText className="w-3.5 h-3.5" />
                            Daily Reports
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveSection('monthly')}
                            className={cn(
                                "px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2",
                                activeSection === 'monthly'
                                    ? "bg-brand-primary text-white shadow-lg shadow-brand-primary/20"
                                    : "text-brand-muted hover:text-brand-text"
                            )}
                        >
                            <BarChart2 className="w-3.5 h-3.5" />
                            Monthly Reports
                        </button>
                    </div>

                    {activeSection === 'daily' ? (
                        <div className="flex flex-wrap gap-3">
                            <button
                                type="button"
                                onClick={handleOpenDailyPdfModal}
                                className="bg-emerald-600 text-white px-5 py-2.5 rounded-xl font-black flex items-center gap-2 transition-all hover:bg-emerald-700 shadow-lg shadow-emerald-600/20 text-xs uppercase tracking-widest active:scale-95"
                            >
                                <Calendar className="w-4 h-4" />
                                Download Report
                            </button>
                            <button
                                onClick={handleExport}
                                className="bg-brand-bg text-brand-muted px-5 py-2.5 rounded-xl font-black flex items-center gap-2 transition-all hover:bg-brand-surface hover:text-brand-text border border-brand-border shadow-sm text-xs uppercase tracking-widest active:scale-95"
                            >
                                <Download className="w-4 h-4" />
                                Export Report
                            </button>
                            <button
                                onClick={() => setShowModal(true)}
                                className="bg-brand-primary text-white px-5 py-2.5 rounded-xl font-black flex items-center gap-2 transition-all hover:opacity-90 active:scale-95 shadow-lg shadow-brand-primary/20 text-xs uppercase tracking-widest"
                            >
                                <Plus className="w-4 h-4" />
                                Assign Task
                            </button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={handleDownloadMonthlyPDF}
                            disabled={monthlyLoading || isGeneratingPDF || monthlyReportRows.length === 0}
                            className="bg-brand-primary text-white px-5 py-2.5 rounded-xl font-black flex items-center gap-2 transition-all hover:opacity-90 active:scale-95 shadow-lg shadow-brand-primary/20 text-xs uppercase tracking-widest disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            {isGeneratingPDF ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Download className="w-4 h-4" />
                            )}
                            Download PDF
                        </button>
                    )}
                </div>
            </div>

            {activeSection === 'daily' ? (
                <>
                    {/* Daily Filters */}
                    <div className="bg-brand-surface border border-brand-border rounded-2xl p-5 flex flex-wrap gap-4 items-end shadow-sm">
                        <div className="min-w-[165px]">
                            <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-1.5 pl-1">From Date</label>
                            <div className="flex items-center gap-2.5 bg-brand-bg border border-brand-border rounded-xl px-3.5 py-2.5 focus-within:ring-2 focus-within:ring-brand-primary/20 transition-all">
                                <Calendar className="w-4 h-4 text-brand-primary flex-shrink-0" />
                                <input
                                    type="date"
                                    value={fromDate}
                                    max={toDate || undefined}
                                    onChange={(e) => setFromDate(e.target.value)}
                                    className="bg-transparent text-brand-text text-xs font-bold focus:outline-none cursor-pointer flex-1"
                                />
                            </div>
                        </div>

                        <div className="min-w-[165px]">
                            <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-1.5 pl-1">To Date</label>
                            <div className="flex items-center gap-2.5 bg-brand-bg border border-brand-border rounded-xl px-3.5 py-2.5 focus-within:ring-2 focus-within:ring-brand-primary/20 transition-all">
                                <Calendar className="w-4 h-4 text-brand-primary flex-shrink-0" />
                                <input
                                    type="date"
                                    value={toDate}
                                    min={fromDate || undefined}
                                    onChange={(e) => setToDate(e.target.value)}
                                    className="bg-transparent text-brand-text text-xs font-bold focus:outline-none cursor-pointer flex-1"
                                />
                            </div>
                        </div>

                        {(fromDate || toDate) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setFromDate('');
                                    setToDate('');
                                }}
                                className="px-3.5 py-2.5 rounded-xl bg-brand-bg border border-brand-border text-[10px] font-black text-brand-muted hover:text-rose-500 hover:border-rose-500/30 uppercase tracking-widest transition-colors"
                            >
                                Clear Dates
                            </button>
                        )}

                        <div className="flex-1 min-w-[210px]">
                            <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-1.5 pl-1">Search</label>
                            <div className="flex items-center gap-3 bg-brand-bg border border-brand-border rounded-xl px-4 py-2.5 focus-within:ring-2 focus-within:ring-brand-primary/20 transition-all">
                                <Search className="w-4 h-4 text-brand-muted" />
                                <input
                                    type="text"
                                    placeholder="Search by description or name..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="bg-transparent text-brand-text text-sm font-bold focus:outline-none w-full"
                                />
                            </div>
                        </div>

                        <div className="md:w-60 w-full">
                            <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-1.5 pl-1">Employee</label>
                            <div className="flex items-center gap-3 bg-brand-bg border border-brand-border rounded-xl px-4 py-2.5 focus-within:ring-2 focus-within:ring-brand-primary/20 transition-all custom-select-container">
                                <Users className="w-4 h-4 text-brand-muted" />
                                <select
                                    value={selectedEmployee}
                                    onChange={(e) => setSelectedEmployee(e.target.value)}
                                    className="bg-transparent text-brand-text text-sm font-bold focus:outline-none w-full cursor-pointer appearance-none uppercase tracking-widest text-[10px]"
                                >
                                    <option value="">All Employees</option>
                                    {Array.isArray(employees) && employees.map(e => (
                                        <option key={e.id} value={e.id} className="bg-brand-surface text-brand-text">{e.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* Task List */}
                    <div className="bg-brand-surface border border-brand-border rounded-2xl overflow-hidden shadow-sm animate-in slide-in-from-bottom-8 duration-700 delay-100">
                        <div className="overflow-x-auto no-scrollbar">
                            <table className="w-full">
                                <thead className="bg-brand-bg/50">
                                    <tr>
                                        <th className="px-4 py-5 text-left text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Date</th>
                                        <th className="px-4 py-5 text-left text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Employee</th>
                                        <th className="px-4 py-5 text-left text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Work Report / Task</th>
                                        <th className="px-4 py-5 text-left text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Priority</th>
                                        <th className="px-4 py-5 text-left text-[10px] font-black text-brand-muted uppercase tracking-[0.2em]">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-brand-border">
                                    {loading ? (
                                        <tr><td colSpan={5} className="px-8 py-10 text-center text-brand-muted font-medium italic">Loading tasks...</td></tr>
                                    ) : visibleDailyTasks.length === 0 ? (
                                        <tr><td colSpan={5} className="px-8 py-10 text-center text-brand-muted font-medium italic">No tasks found for the selected date range.</td></tr>
                                    ) : (
                                        visibleDailyTasks.map((task) => (
                                            <tr key={task.id} className="hover:bg-brand-bg/30 transition-colors group">
                                                <td className="px-4 py-6 whitespace-nowrap">
                                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-brand-bg border border-brand-border text-xs font-black text-brand-text tabular-nums">
                                                        <Calendar className="w-3 h-3 text-brand-primary" />
                                                        {task.date}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-6 whitespace-nowrap">
                                                    <div className="text-brand-text font-black text-sm">{getEmployeeName(task.employeeId)}</div>
                                                    <div className="flex items-center gap-2 mt-1">
                                                        <span className={cn(
                                                            "text-[9px] font-black px-2 py-0.5 rounded-full border tracking-widest uppercase",
                                                            task.type === 'Task' ? "bg-brand-primary/10 text-brand-primary border-brand-primary/20" : "bg-teal-500/10 text-teal-600 border-teal-500/20"
                                                        )}>
                                                            {task.type || 'Work Report'}
                                                        </span>
                                                    </div>
                                                </td>
                                                    <td className="px-4 py-6 text-brand-text font-medium text-sm max-w-md italic">
                                                        "{task.description}"
                                                    </td>
                                                    <td className="px-4 py-6 whitespace-nowrap">
                                                        <span className={`px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border ${task.priority === 'High' ? 'bg-rose-500/10 text-rose-600 border-rose-500/20' :
                                                            task.priority === 'Medium' ? 'bg-amber-500/10 text-amber-600 border-amber-500/20' :
                                                                'bg-indigo-500/10 text-indigo-600 border-indigo-500/20'
                                                            }`}>
                                                            {task.priority}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-6 whitespace-nowrap">
                                                        <span className={`flex items-center gap-2.5 text-[10px] font-black uppercase tracking-[0.2em] px-4 py-2 rounded-2xl border ${task.status === 'Completed' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' :
                                                            task.status === 'In Progress' ? 'bg-indigo-500/10 text-indigo-600 border-indigo-500/20' :
                                                                'bg-brand-muted/10 text-brand-muted border-brand-border'
                                                            }`}>
                                                            <span className={`w-2 h-2 rounded-full ${task.status === 'Completed' ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' :
                                                                task.status === 'In Progress' ? 'bg-indigo-500 animate-pulse' :
                                                                    'bg-brand-muted'
                                                                }`}></span>
                                                            {task.status}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            ) : (
                <div className="space-y-6 animate-in fade-in duration-300">
                    {/* Sub-tab bar & Month/Year Controls */}
                    <div className="bg-brand-surface border border-brand-border rounded-2xl p-5 shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-brand-border">
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setMonthlyTab('all-employees')}
                                    className={cn(
                                        "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest border transition-all",
                                        monthlyTab === 'all-employees'
                                            ? "bg-brand-primary-light text-brand-primary border-brand-primary/30 shadow-sm"
                                            : "bg-brand-bg text-brand-muted border-brand-border"
                                    )}
                                >
                                    All Employee Report
                                </button>
                                <span className="text-xs font-bold text-brand-muted hidden sm:inline">
                                    • {selectedMonthLabel} {reportYear}
                                </span>
                            </div>

                            <label className="flex items-center gap-2 text-[10px] font-black uppercase text-brand-muted tracking-widest cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={includeInactive}
                                    onChange={(e) => setIncludeInactive(e.target.checked)}
                                    className="rounded border-brand-border text-brand-primary focus:ring-0 cursor-pointer"
                                />
                                Include Inactive
                            </label>
                        </div>

                        <div className="flex flex-wrap items-center gap-4">
                            <div className="custom-select-container">
                                <select
                                    value={reportMonth}
                                    onChange={(e) => setReportMonth(e.target.value)}
                                    className="bg-brand-bg border border-brand-border rounded-xl px-4 py-2.5 text-brand-text font-bold text-xs uppercase tracking-wider outline-none cursor-pointer pr-8"
                                >
                                    {MONTH_OPTIONS.map(m => (
                                        <option key={m.v} value={m.v} className="bg-brand-surface text-brand-text">{m.l}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="custom-select-container">
                                <select
                                    value={reportYear}
                                    onChange={(e) => setReportYear(Number(e.target.value))}
                                    className="bg-brand-bg border border-brand-border rounded-xl px-4 py-2.5 text-brand-text font-bold text-xs uppercase tracking-wider outline-none cursor-pointer pr-8"
                                >
                                    {availableYears.map(y => (
                                        <option key={y} value={y} className="bg-brand-surface text-brand-text">{y}</option>
                                    ))}
                                </select>
                            </div>

                            {isAdmin && (
                                <div className="custom-select-container">
                                    <select
                                        value={monthlyBranchFilter}
                                        onChange={(e) => setMonthlyBranchFilter(e.target.value)}
                                        className="bg-brand-bg border border-brand-border rounded-xl px-4 py-2.5 text-brand-text font-bold text-xs uppercase tracking-wider outline-none cursor-pointer pr-8"
                                    >
                                        <option value="All" className="bg-brand-surface text-brand-text">All Branches</option>
                                        {branchOptions.map(b => (
                                            <option key={b} value={b} className="bg-brand-surface text-brand-text">{b}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div className="flex items-center gap-3 bg-brand-bg border border-brand-border rounded-xl px-4 py-2.5 flex-1 min-w-[200px] focus-within:ring-2 focus-within:ring-brand-primary/20">
                                <Search className="w-4 h-4 text-brand-muted" />
                                <input
                                    type="text"
                                    placeholder="Search by employee name, ID, department..."
                                    value={monthlySearch}
                                    onChange={(e) => setMonthlySearch(e.target.value)}
                                    className="bg-transparent text-brand-text text-xs font-bold focus:outline-none w-full"
                                />
                            </div>
                        </div>
                    </div>

                    {/* KPI Summary Cards */}
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                        <div className="bg-brand-surface border border-brand-border rounded-2xl p-4 shadow-sm">
                            <p className="text-[10px] font-black uppercase tracking-widest text-brand-muted">Employees</p>
                            <p className="text-2xl font-black text-brand-text mt-1">{monthlySummary.totalEmployees}</p>
                        </div>
                        <div className="bg-brand-surface border border-brand-border rounded-2xl p-4 shadow-sm">
                            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600">Present / Late</p>
                            <p className="text-2xl font-black text-brand-text mt-1">{monthlySummary.totalPresentDays}</p>
                        </div>
                        <div className="bg-brand-surface border border-brand-border rounded-2xl p-4 shadow-sm">
                            <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500">Approved Leaves</p>
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <span className="text-2xl font-black text-brand-text">{monthlySummary.totalApprovedLeaves}</span>
                                {monthlySummary.totalEmergencyLeaves > 0 && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-rose-500 text-white">
                                        <AlertTriangle className="w-2.5 h-2.5" />
                                        {monthlySummary.totalEmergencyLeaves} Emerg
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="bg-brand-surface border border-brand-border rounded-2xl p-4 shadow-sm">
                            <p className="text-[10px] font-black uppercase tracking-widest text-amber-500">Approved Perms</p>
                            <p className="text-2xl font-black text-brand-text mt-1">{monthlySummary.totalApprovedPermissions}</p>
                        </div>
                        <div className="bg-brand-surface border border-brand-border rounded-2xl p-4 shadow-sm col-span-2 md:col-span-1">
                            <p className="text-[10px] font-black uppercase tracking-widest text-brand-primary">Total Payroll / Gross</p>
                            <p className="text-2xl font-black text-brand-text mt-1">₹{Math.round(monthlySummary.totalPayrollAmount).toLocaleString('en-IN')}</p>
                        </div>
                    </div>

                    {/* All Employee Report Table - Desktop */}
                    <div className="hidden lg:block bg-brand-surface border border-brand-border rounded-2xl overflow-hidden shadow-sm">
                        <div className="overflow-x-auto no-scrollbar">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-table-header border-b border-brand-border text-[10px] font-black uppercase text-brand-muted tracking-widest">
                                        <th className="px-4 py-4">Employee</th>
                                        <th className="px-4 py-4">Dept / Branch</th>
                                        <th className="px-4 py-4">Attendance (P / H / L / A)</th>
                                        <th className="px-4 py-4">Leaves</th>
                                        <th className="px-4 py-4">Permissions</th>
                                        <th className="px-4 py-4">Tasks</th>
                                        <th className="px-4 py-4 text-right">Monthly Gross</th>
                                        <th className="px-4 py-4 text-right">Net Paid</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-brand-border">
                                    {monthlyLoading ? (
                                        <tr>
                                            <td colSpan={8} className="px-6 py-12 text-center text-brand-muted font-medium italic">
                                                Loading monthly employee report...
                                            </td>
                                        </tr>
                                    ) : monthlyReportRows.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="px-6 py-12 text-center text-brand-muted font-medium italic">
                                                No employee records found for {selectedMonthLabel} {reportYear}.
                                            </td>
                                        </tr>
                                    ) : (
                                        monthlyReportRows.map((row) => (
                                            <tr key={row.employeeId} className="hover:bg-brand-bg/30 transition-colors">
                                                <td className="px-4 py-4 whitespace-nowrap">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-sm font-black text-brand-text">{row.name}</span>
                                                        {row.status !== 'Active' && (
                                                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-rose-500/10 text-rose-500 border border-rose-500/20">
                                                                {row.status}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[10px] font-bold text-brand-muted uppercase tracking-wider mt-0.5">{row.employeeId}</div>
                                                </td>
                                                <td className="px-4 py-4 whitespace-nowrap">
                                                    <div className="text-xs font-bold text-brand-text">{row.department}</div>
                                                    <div className="text-[10px] font-bold text-brand-primary uppercase tracking-wider mt-0.5">{row.branchName}</div>
                                                </td>
                                                <td className="px-4 py-4 whitespace-nowrap">
                                                    <div className="flex items-center gap-2 text-[11px] font-black">
                                                        <span className="text-emerald-600">P:{row.presentDays}</span>
                                                        <span className="text-blue-500">H:{row.halfDays}</span>
                                                        <span className="text-amber-500">L:{row.lateDays}</span>
                                                        <span className="text-rose-500">A:{row.absentDays}</span>
                                                    </div>
                                                    <div className="text-[10px] text-brand-muted font-bold mt-0.5">
                                                        {row.totalAttendanceHours.toFixed(1)} hrs logged
                                                    </div>
                                                </td>
                                                <td className="px-4 py-4 whitespace-nowrap">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="text-xs font-bold text-brand-text">
                                                            {row.leavesApproved}/{row.leavesTotal} Appr
                                                        </span>
                                                        {row.leavesPending > 0 && (
                                                            <span className="text-[10px] font-bold text-amber-500">
                                                                ({row.leavesPending} Pend)
                                                            </span>
                                                        )}
                                                        {row.emergencyLeaves > 0 && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-rose-500 text-white">
                                                                <AlertTriangle className="w-2.5 h-2.5" />
                                                                {row.emergencyLeaves} Emerg
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-4 whitespace-nowrap">
                                                    <span className="text-xs font-bold text-brand-text">
                                                        {row.permissionsApproved}/{row.permissionsTotal} Appr
                                                    </span>
                                                    {row.permissionsPending > 0 && (
                                                        <span className="text-[10px] font-bold text-amber-500 block">
                                                            {row.permissionsPending} Pending
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-4 whitespace-nowrap text-xs font-bold text-brand-text">
                                                    {row.tasksCompleted}/{row.tasksTotal} Done
                                                </td>
                                                <td className="px-4 py-4 whitespace-nowrap text-right text-xs font-bold text-brand-muted">
                                                    ₹{Math.round(row.configuredGross).toLocaleString('en-IN')}
                                                </td>
                                                <td className="px-4 py-4 whitespace-nowrap text-right">
                                                    {row.netSalary !== null ? (
                                                        <span className="text-sm font-black text-emerald-600">
                                                            ₹{Math.round(row.netSalary).toLocaleString('en-IN')}
                                                        </span>
                                                    ) : (
                                                        <span className="text-[10px] font-black uppercase tracking-wider text-brand-muted bg-brand-bg px-2.5 py-1 rounded-lg border border-brand-border">
                                                            Not Processed
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* All Employee Report Cards - Mobile */}
                    <div className="lg:hidden space-y-4">
                        {monthlyLoading ? (
                            <div className="bg-brand-surface border border-brand-border rounded-2xl p-8 text-center text-brand-muted italic">
                                Loading monthly employee report...
                            </div>
                        ) : monthlyReportRows.length === 0 ? (
                            <div className="bg-brand-surface border border-brand-border rounded-2xl p-8 text-center text-brand-muted italic">
                                No employee records found for {selectedMonthLabel} {reportYear}.
                            </div>
                        ) : (
                            monthlyReportRows.map((row) => (
                                <div key={row.employeeId} className="bg-brand-surface border border-brand-border rounded-2xl p-5 shadow-sm space-y-4">
                                    <div className="flex justify-between items-start gap-3">
                                        <div>
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h3 className="text-sm font-black text-brand-text">{row.name}</h3>
                                                {row.emergencyLeaves > 0 && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-rose-500 text-white">
                                                        <AlertTriangle className="w-2.5 h-2.5" />
                                                        {row.emergencyLeaves} Emerg Leave
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[10px] font-bold text-brand-muted uppercase tracking-wider mt-0.5">
                                                {row.employeeId} • {row.department} • {row.branchName}
                                            </p>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-[10px] font-black uppercase text-brand-muted">Net Paid</p>
                                            <p className="text-sm font-black text-emerald-600">
                                                {row.netSalary !== null ? `₹${Math.round(row.netSalary).toLocaleString('en-IN')}` : 'Pending'}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3 pt-3 border-t border-brand-border border-dashed text-xs">
                                        <div>
                                            <span className="text-[10px] font-black uppercase text-brand-muted block">Attendance</span>
                                            <span className="font-bold text-brand-text">P:{row.presentDays} H:{row.halfDays} L:{row.lateDays} A:{row.absentDays}</span>
                                        </div>
                                        <div>
                                            <span className="text-[10px] font-black uppercase text-brand-muted block">Leaves / Perms</span>
                                            <span className="font-bold text-brand-text">
                                                L: {row.leavesApproved}/{row.leavesTotal} • P: {row.permissionsApproved}/{row.permissionsTotal}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}

            {/* Daily Report Date-Range Download Modal */}
            {showDailyPdfModal && (
                <div
                    className="fixed inset-0 bg-brand-bg/80 backdrop-blur-md flex items-center justify-center z-50 p-4"
                    onClick={() => setShowDailyPdfModal(false)}
                >
                    <div
                        className="bg-brand-surface border border-brand-border rounded-[2rem] w-full max-w-lg p-6 md:p-8 shadow-2xl relative"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-center mb-6 pb-4 border-b border-brand-border">
                            <div>
                                <h2 className="text-xl font-black text-brand-text tracking-tight uppercase">Download Daily Report</h2>
                                <p className="text-brand-muted text-[10px] font-bold uppercase tracking-widest mt-1">
                                    Select a calendar date range to export PDF
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowDailyPdfModal(false)}
                                className="p-2 hover:bg-brand-bg rounded-xl text-brand-muted hover:text-brand-text transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="space-y-5">
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => applyDailyPdfPreset('today')}
                                    className="px-3 py-1.5 rounded-lg bg-brand-bg border border-brand-border text-[10px] font-black uppercase tracking-widest text-brand-muted hover:text-brand-primary hover:border-brand-primary/40 transition-colors"
                                >
                                    Today
                                </button>
                                <button
                                    type="button"
                                    onClick={() => applyDailyPdfPreset('last7')}
                                    className="px-3 py-1.5 rounded-lg bg-brand-bg border border-brand-border text-[10px] font-black uppercase tracking-widest text-brand-muted hover:text-brand-primary hover:border-brand-primary/40 transition-colors"
                                >
                                    Last 7 Days
                                </button>
                                <button
                                    type="button"
                                    onClick={() => applyDailyPdfPreset('month')}
                                    className="px-3 py-1.5 rounded-lg bg-brand-bg border border-brand-border text-[10px] font-black uppercase tracking-widest text-brand-muted hover:text-brand-primary hover:border-brand-primary/40 transition-colors"
                                >
                                    This Month
                                </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">From Date</label>
                                    <input
                                        type="date"
                                        value={dailyPdfFromDate}
                                        onChange={(e) => setDailyPdfFromDate(e.target.value)}
                                        className="w-full bg-brand-bg border border-brand-border rounded-xl p-3 text-brand-text font-bold text-xs focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">To Date</label>
                                    <input
                                        type="date"
                                        value={dailyPdfToDate}
                                        min={dailyPdfFromDate}
                                        onChange={(e) => setDailyPdfToDate(e.target.value)}
                                        className="w-full bg-brand-bg border border-brand-border rounded-xl p-3 text-brand-text font-bold text-xs focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary outline-none"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Employee Filter</label>
                                <select
                                    value={dailyPdfEmployee}
                                    onChange={(e) => setDailyPdfEmployee(e.target.value)}
                                    className="w-full bg-brand-bg border border-brand-border rounded-xl p-3 text-brand-text font-bold text-xs focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary outline-none cursor-pointer"
                                >
                                    <option value="">All Employees</option>
                                    {Array.isArray(employees) && employees.map((e) => (
                                        <option key={e.id} value={e.id}>{e.name}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="bg-brand-bg border border-brand-border rounded-xl p-4 flex items-center justify-between gap-4">
                                <div>
                                    <span className="text-[10px] font-black uppercase tracking-widest text-brand-muted block">Report Summary</span>
                                    {dailyPdfLoading ? (
                                        <span className="text-xs font-bold text-brand-text flex items-center gap-2 mt-1">
                                            <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-primary" /> Loading records...
                                        </span>
                                    ) : dailyPdfFromDate > dailyPdfToDate ? (
                                        <span className="text-xs font-bold text-rose-500 mt-1 block">From Date must be on or before To Date.</span>
                                    ) : (
                                        <span className="text-xs font-bold text-brand-text mt-1 block">
                                            {dailyPdfFilteredTasks.length} {dailyPdfFilteredTasks.length === 1 ? 'entry' : 'entries'} found ({dailyPdfFromDate} to {dailyPdfToDate})
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowDailyPdfModal(false)}
                                    className="flex-1 bg-brand-bg text-brand-muted py-3 px-4 rounded-xl font-black uppercase tracking-widest text-[10px] border border-brand-border hover:text-brand-text transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDownloadDailyRangePDF}
                                    disabled={dailyPdfLoading || isGeneratingDailyPDF || !dailyPdfFromDate || !dailyPdfToDate || dailyPdfFromDate > dailyPdfToDate || dailyPdfFilteredTasks.length === 0}
                                    className="flex-[2] bg-brand-primary text-white py-3 px-4 rounded-xl font-black uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 hover:opacity-90 transition-all shadow-lg shadow-brand-primary/20 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    {isGeneratingDailyPDF ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                                    Download PDF
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Add Task Modal */}
            {showModal && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowModal(false)}>
                    <div className="bg-brand-surface border border-brand-border rounded-3xl w-full max-w-md p-5 md:p-8 shadow-2xl animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto no-scrollbar" onClick={e => e.stopPropagation()}>
                        <div className="flex justify-between items-center mb-8">
                            <div>
                                <h2 className="text-xl font-black text-brand-text uppercase tracking-tight">Assign Task</h2>
                                <p className="text-brand-muted text-[10px] font-bold uppercase tracking-widest mt-1">Direct employee activity</p>
                            </div>
                            <button onClick={() => setShowModal(false)} className="p-2 hover:bg-brand-bg rounded-xl transition-colors group">
                                <Plus className="w-6 h-6 rotate-45 text-brand-muted group-hover:text-brand-text transition-colors" />
                            </button>
                        </div>

                        <form onSubmit={handleAddTask} className="space-y-6">
                            <div>
                                <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Target Employee</label>
                                <select
                                    className="w-full bg-brand-bg border border-brand-border rounded-2xl p-4 text-brand-text font-black text-xs h-[52px] appearance-none cursor-pointer focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary outline-none transition-all shadow-inner uppercase tracking-wider"
                                    value={formData.employeeId}
                                    onChange={e => setFormData({ ...formData, employeeId: e.target.value })}
                                    required
                                >
                                    <option value="">Select Employee</option>
                                    {employees.filter(e => e.status !== 'Inactive' && e.status !== 'Suspended').map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                                </select>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Task / Goal Description</label>
                                <textarea
                                    className="w-full bg-brand-bg border border-brand-border rounded-2xl p-4 text-brand-text font-medium text-sm placeholder-brand-muted focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary outline-none transition-all shadow-inner italic min-h-[100px] resize-none"
                                    placeholder="Describe the objective or requirements..."
                                    value={formData.description}
                                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                                    required
                                ></textarea>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Assign Date</label>
                                    <input
                                        type="date"
                                        className="w-full bg-brand-bg border border-brand-border rounded-2xl p-4 text-brand-text font-black text-xs h-[52px] focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary outline-none transition-all shadow-inner uppercase tracking-wider cursor-pointer"
                                        value={formData.date}
                                        onChange={e => setFormData({ ...formData, date: e.target.value })}
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-brand-muted uppercase tracking-widest mb-2 pl-1">Priority</label>
                                    <select
                                        className="w-full bg-brand-bg border border-brand-border rounded-2xl p-4 text-brand-text font-black text-xs h-[52px] appearance-none cursor-pointer focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary outline-none transition-all shadow-inner uppercase tracking-wider"
                                        value={formData.priority}
                                        onChange={e => setFormData({ ...formData, priority: e.target.value })}
                                    >
                                        <option value="Low">Low</option>
                                        <option value="Medium">Medium</option>
                                        <option value="High">High</option>
                                    </select>
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowModal(false)}
                                    className="flex-1 bg-brand-bg text-brand-muted p-4 rounded-2xl font-black uppercase tracking-widest text-[10px] border border-brand-border hover:bg-brand-surface hover:text-brand-text transition-all active:scale-95"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="flex-[2] bg-brand-primary text-white p-4 rounded-2xl font-black flex items-center justify-center gap-3 hover:scale-[1.02] active:scale-[0.98] transition-all shadow-xl shadow-brand-primary/30 border-t border-white/20 uppercase tracking-[0.2em] text-[10px]"
                                >
                                    Assign Task
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Reports;
