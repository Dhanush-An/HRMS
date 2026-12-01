import { useState, useEffect } from 'react';
import api from '../../api';
import { ChevronLeft, ChevronRight, Clock, CheckCircle, XCircle, Sparkles, Inbox, Download, Calendar, FileCheck } from 'lucide-react';
import { cn } from '../../utils/cn';
import { generateAttendancePDF } from '../../utils/generateAttendancePDF';
import {
    findApprovedLeaveForDate,
    findApprovedPermissionsForDate,
    getApprovedLeaveDatesInMonth,
    getApprovedPermissionsInMonth,
    matchesEmployeeRecord,
    normalizeDateStr
} from '../../utils/attendanceUtils';

interface AttendanceRecord {
    id: string;
    employeeId: string;
    date: string; // YYYY-MM-DD
    status: 'Present' | 'Absent' | 'Late' | 'Half Day' | 'Leave' | 'Sunday';
    checkIn?: string;
    checkOut?: string;
    workHours?: number;
    workMode?: string;
    workLocation?: string;
    shiftType?: string;
}

const formatTimeTo12Hour = (time?: string) => {
    if (!time || time === '--:--') return '--:--';
    try {
        const [hours, minutes] = time.split(':');
        const hour = parseInt(hours, 10);
        const ampm = hour >= 12 ? 'PM' : 'AM';
        const hour12 = hour % 12 || 12;
        return `${hour12}:${minutes} ${ampm}`;
    } catch (e) {
        return time;
    }
};

const calculateWorkingHours = (checkIn?: string, checkOut?: string, dbWorkHours?: number) => {
    if (!checkIn || !checkOut || checkIn === '--:--' || checkOut === '--:--') {
        return dbWorkHours ? `${dbWorkHours.toFixed(1)} hrs` : '--:--';
    }
    try {
        const [inH, inM] = checkIn.split(':').map(Number);
        const [outH, outM] = checkOut.split(':').map(Number);
        
        let diffMins = (outH * 60 + outM) - (inH * 60 + inM);
        if (diffMins < 0) diffMins += 24 * 60;
        
        const hrs = Math.floor(diffMins / 60);
        const mins = diffMins % 60;
        
        return `${hrs}h ${mins}m`;
    } catch {
        return dbWorkHours ? `${dbWorkHours.toFixed(1)} hrs` : '--:--';
    }
};

const EmployeeAttendance = () => {
    const [currentDate, setCurrentDate] = useState(new Date());
    const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
    const [leaves, setLeaves] = useState<any[]>([]);
    const [permissions, setPermissions] = useState<any[]>([]);
    const [loading, setLoading] = useState(false);
    const [selectedDayStats, setSelectedDayStats] = useState<any | null>(null);
    const [employeeInfo, setEmployeeInfo] = useState<any>(null);

    // Get number of days in month
    const getDaysInMonth = (date: Date) => {
        return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    };

    // Get day of week for first day of month (0-6)
    const getFirstDayOfMonth = (date: Date) => {
        return new Date(date.getFullYear(), date.getMonth(), 1).getDay();
    };

    useEffect(() => {
        fetchAttendance();
    }, [currentDate]);

    const getMatchTarget = (userObj: any, empObj: any) => ({
        ...(empObj || {}),
        id: empObj?.id || userObj?.id,
        employeeId: empObj?.employeeId || userObj?.id,
        _id: empObj?._id || userObj?._id,
        email: empObj?.email || userObj?.email,
        username: empObj?.username || userObj?.username,
        name: empObj?.name || userObj?.name,
    });

    const fetchAttendance = async () => {
        setLoading(true);
        const userStr = localStorage.getItem('user');
        const user = userStr ? JSON.parse(userStr) : null;

        if (!user) return; // Should handle redirect if no user

        try {
            const encodedId = encodeURIComponent(user.id || '');
            const [attRes, empRes, leavesRes, permsRes] = await Promise.all([
                api.get(`/api/attendance?employeeId=${encodedId}`),
                employeeInfo ? Promise.resolve(null) : api.get(`/api/employees/${encodedId}`),
                api.get(`/api/leaves?employeeId=${encodedId}`),
                api.get('/api/permissions/my')
            ]);

            let latestEmpInfo = employeeInfo;
            if (empRes) {
                if (empRes.ok) {
                    const empData = await empRes.json();
                    if (empData && (empData.employeeId || empData.name)) {
                        latestEmpInfo = empData;
                        setEmployeeInfo(empData);
                    }
                } else {
                    const fallbackEmp = {
                        id: user.id,
                        employeeId: user.id,
                        name: user.name,
                        role: user.role,
                        email: user.email
                    };
                    latestEmpInfo = fallbackEmp;
                    setEmployeeInfo(fallbackEmp);
                }
            }

            const matchTarget = getMatchTarget(user, latestEmpInfo);

            const data = attRes.ok ? await attRes.json() : [];
            const userAttendance = Array.isArray(data)
                ? data.filter((r: any) => matchesEmployeeRecord(r, matchTarget))
                : [];
            setAttendance(userAttendance);

            const leavesData = leavesRes.ok ? await leavesRes.json() : [];
            const userLeaves = Array.isArray(leavesData)
                ? leavesData.filter((l: any) => matchesEmployeeRecord(l, matchTarget))
                : [];
            setLeaves(userLeaves);

            const permsData = permsRes.ok ? await permsRes.json() : [];
            setPermissions(Array.isArray(permsData) ? permsData : []);
        } catch (error) {
            console.error("Error fetching attendance:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleDownloadLedger = () => {
        const userStr = localStorage.getItem('user');
        const user = userStr ? JSON.parse(userStr) : null;
        const empTarget = employeeInfo || (user ? { name: user.name, employeeId: user.id, role: user.role } : null);
        if (!empTarget) return;
        generateAttendancePDF(empTarget, currentDate, attendance, leaves, permissions);
    };

    const handlePrevMonth = () => {
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
        setSelectedDayStats(null);
    };

    const handleNextMonth = () => {
        setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
        setSelectedDayStats(null);
    };

    const getDayStatus = (day: number) => {
        const dateStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const userStr = localStorage.getItem('user');
        const user = userStr ? JSON.parse(userStr) : null;
        const matchTarget = getMatchTarget(user, employeeInfo);
        const record = attendance.find(r => normalizeDateStr(r.date) === dateStr);
        const approvedLeave = findApprovedLeaveForDate(dateStr, leaves, matchTarget);
        const dayPermissions = findApprovedPermissionsForDate(dateStr, permissions, matchTarget);

        if (!record || (record.status === 'Absent' && approvedLeave)) {
            const date = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            
            const isWeeklyOff = date.getDay() === 0;

            if (isWeeklyOff) {
                return {
                    id: `sunday-${dateStr}`,
                    employeeId: '',
                    date: dateStr,
                    status: 'Sunday' as any,
                    isWeeklyOff: true,
                    permissions: dayPermissions
                } as any;
            }

            if (approvedLeave) {
                return {
                    id: `leave-${dateStr}`,
                    employeeId: matchTarget.employeeId || '',
                    date: dateStr,
                    status: 'Leave' as const,
                    leaveType: approvedLeave.type,
                    isApprovedLeave: true,
                    isSynthetic: true,
                    permissions: dayPermissions
                } as any;
            }

            // If the date is in the past and no record exists, mark as Absent
            if (date < today) {
                return {
                    id: `absent-${dateStr}`,
                    employeeId: '',
                    date: dateStr,
                    status: 'Absent' as const,
                    isSynthetic: true,
                    permissions: dayPermissions
                } as any;
            }

            if (dayPermissions.length > 0) {
                return {
                    id: `perm-${dateStr}`,
                    employeeId: matchTarget.employeeId || '',
                    date: dateStr,
                    status: 'Permission' as any,
                    isPermissionOnly: true,
                    permissions: dayPermissions
                } as any;
            }
        }
        return record ? { ...record, permissions: dayPermissions } as any : record;
    };

    const handleDayClick = (record: AttendanceRecord | undefined) => {
        if (record) {
            setSelectedDayStats(record);
        } else {
            setSelectedDayStats(null);
        }
    };

    const renderCalendar = () => {
        const daysInMonth = getDaysInMonth(currentDate);
        const firstDay = getFirstDayOfMonth(currentDate);
        const days = [];

        // Empty cells for previous month
        for (let i = 0; i < firstDay; i++) {
            days.push(<div key={`empty-${i}`} className="h-16 md:h-24 lg:h-28 bg-brand-bg/20 border border-brand-border/10 opacity-30"></div>);
        }

        // Days of current month
        for (let day = 1; day <= daysInMonth; day++) {
            const record = getDayStatus(day);
            const isToday =
                day === new Date().getDate() &&
                currentDate.getMonth() === new Date().getMonth() &&
                currentDate.getFullYear() === new Date().getFullYear();

            let statusStyles = "";

            if (record) {
                if (record.status === 'Present') {
                    statusStyles = "bg-status-approved/10 border-status-approved/20 hover:bg-status-approved/20";
                } else if (record.status === 'Leave') {
                    statusStyles = "bg-amber-500/10 border-amber-500/20 hover:bg-amber-500/20";
                } else if (record.status === 'Absent' || record.status === 'Sunday') {
                    const isSunday = (record as any).isWeeklyOff || record.status === 'Sunday';
                    const isSyntheticAbsent = (record as any).isSynthetic;
                    statusStyles = (isSunday)
                        ? "bg-brand-primary/5 border-brand-primary/10 hover:bg-brand-primary/10"
                        : (isSyntheticAbsent)
                            ? "bg-status-rejected/5 border-status-rejected/10 hover:bg-status-rejected/20"
                            : "bg-status-rejected/10 border-status-rejected/20 hover:bg-status-rejected/20";
                } else if (record.status === 'Half Day') {
                    statusStyles = "bg-status-pending/10 border-status-pending/20 hover:bg-status-pending/20";
                } else if (record.status === 'Late') {
                    statusStyles = "bg-brand-primary/10 border-brand-primary/20 hover:bg-brand-primary/20";
                } else if ((record as any).isPermissionOnly) {
                    statusStyles = "bg-indigo-500/10 border-indigo-500/20 hover:bg-indigo-500/20";
                }
            } else {
                statusStyles = "bg-brand-surface border-brand-border hover:bg-brand-bg";
            }

            const todayStyles = isToday ? "ring-2 ring-brand-primary z-10" : "";

            days.push(
                <div
                    key={day}
                    onClick={() => handleDayClick(record)}
                    className={cn(
                        "h-16 md:h-24 lg:h-28 p-1 md:p-3 border rounded-xl transition-all cursor-pointer relative group",
                        statusStyles,
                        todayStyles
                    )}
                >
                    <div className="flex justify-between items-start">
                        <span className={cn(
                            "text-[10px] md:text-xs font-black p-0.5 md:p-1 rounded-lg flex items-center justify-center w-5 h-5 md:w-6 md:h-6",
                            isToday ? "bg-brand-primary text-white" : "text-brand-muted group-hover:text-brand-text"
                        )}>{day}</span>
                        {record && (
                            <div className="flex items-center gap-1">
                                {Array.isArray((record as any).permissions) && (record as any).permissions.length > 0 && (
                                    <div className="bg-indigo-500/15 p-0.5 md:p-1 rounded-lg" title="Approved Permission">
                                        <FileCheck className="w-2.5 h-2.5 md:w-3 md:h-3 text-indigo-500" />
                                    </div>
                                )}
                                <div className="bg-brand-surface/50 p-0.5 md:p-1 rounded-lg">
                                    {record.status === 'Present' && <CheckCircle className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 text-status-approved" />}
                                    {record.status === 'Leave' && <Calendar className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 text-amber-500" />}
                                    {record.status === 'Sunday' && (
                                        <Clock className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 text-brand-primary opacity-60" />
                                    )}
                                    {record.status === 'Absent' && <XCircle className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 text-status-rejected" />}
                                    {record.status === 'Late' && <Clock className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 text-brand-primary" />}
                                    {record.status === 'Half Day' && <Clock className="w-2.5 h-2.5 md:w-3.5 md:h-3.5 text-status-pending" />}
                                </div>
                            </div>
                        )}
                    </div>

                    {record && ((record as any).isWeeklyOff || record.status === 'Sunday') && (
                        <div className="mt-1 md:mt-2 text-center">
                            <span className="text-[7px] md:text-[10px] font-black uppercase tracking-tighter text-brand-primary opacity-60">Sunday</span>
                        </div>
                    )}

                    {record && !(record as any).isWeeklyOff && !(record as any).isSynthetic && !(record as any).isPermissionOnly && record.status !== 'Leave' && (
                        <div className="mt-auto absolute bottom-1 md:bottom-2 left-1 md:left-2 right-1 md:right-2 space-y-0 md:space-y-1">
                            {record.shiftType && (
                                <span className={cn(
                                    "block text-[6px] md:text-[8px] font-black uppercase truncate",
                                    record.shiftType === 'Night Shift' ? "text-brand-primary" : "text-amber-500"
                                )}>
                                    {record.shiftType === 'Night Shift' ? 'Night' : 'Day'}
                                </span>
                            )}
                            <div className="flex justify-between items-center text-[7px] md:text-[9px] font-black uppercase tracking-widest text-brand-muted">
                                <span>{record.checkIn ? formatTimeTo12Hour(record.checkIn) : '--:--'}</span>
                                <span className="opacity-50">-</span>
                                <span>{record.checkOut ? formatTimeTo12Hour(record.checkOut) : '--:--'}</span>
                            </div>
                            <div className="h-0.5 md:h-1 w-full bg-brand-border rounded-full overflow-hidden mt-0.5">
                                <div
                                    className={cn("h-full",
                                        record.status === 'Present' ? "bg-status-approved" :
                                            record.status === 'Late' ? "bg-brand-primary" : "bg-brand-muted"
                                    )}
                                    style={{ width: record.workHours ? `${Math.min((record.workHours / 9) * 100, 100)}%` : '0%' }}
                                />
                            </div>
                        </div>
                    )}

                    {record && (record.status === 'Leave' || (record as any).isApprovedLeave) && (
                        <div className="mt-auto absolute bottom-1 md:bottom-2 left-1 md:left-2 right-1 md:right-2">
                            <div className="text-center py-1 bg-amber-500/15 rounded-lg border border-amber-500/20">
                                <span className="text-[7px] md:text-[9px] font-black uppercase tracking-tighter text-amber-600">Leave</span>
                            </div>
                        </div>
                    )}

                    {record && (record as any).isPermissionOnly && (
                        <div className="mt-auto absolute bottom-1 md:bottom-2 left-1 md:left-2 right-1 md:right-2">
                            <div className="text-center py-1 bg-indigo-500/10 rounded-lg border border-indigo-500/20">
                                <span className="text-[7px] md:text-[9px] font-black uppercase tracking-tighter text-indigo-500">Permission</span>
                            </div>
                        </div>
                    )}

                    {record && record.status === 'Absent' && !(record as any).isApprovedLeave && (
                        <div className="mt-auto absolute bottom-1 md:bottom-2 left-1 md:left-2 right-1 md:right-2">
                             <div className="text-center py-1 bg-status-rejected/10 rounded-lg border border-status-rejected/10">
                                <span className="text-[7px] md:text-[9px] font-black uppercase tracking-tighter text-status-rejected opacity-80">Absent</span>
                             </div>
                        </div>
                    )}
                </div>
            );
        }

        return days;
    };

    return (
        <div className="space-y-4 md:space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                    <h1 className="text-3xl font-black text-brand-text tracking-tight uppercase">Time Ledger</h1>
                    <p className="text-brand-muted font-medium italic">Tracking your professional commitment daily.</p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-4 p-1.5 bg-brand-surface rounded-xl border border-brand-border shadow-sm">
                        <button onClick={handlePrevMonth} className="p-2 hover:bg-brand-bg rounded-lg text-brand-muted hover:text-brand-primary transition-all active:scale-95">
                            <ChevronLeft className="w-5 h-5" />
                        </button>
                        <div className="flex flex-col items-center min-w-[140px]">
                            <span className="text-brand-text font-black text-xs uppercase tracking-widest">
                                {currentDate.toLocaleString('default', { month: 'long' })}
                            </span>
                            <span className="text-brand-muted text-[9px] font-bold">
                                {currentDate.getFullYear()}
                            </span>
                        </div>
                        <button onClick={handleNextMonth} className="p-2 hover:bg-brand-bg rounded-lg text-brand-muted hover:text-brand-primary transition-all active:scale-95">
                            <ChevronRight className="w-5 h-5" />
                        </button>
                    </div>

                    <button
                        onClick={handleDownloadLedger}
                        disabled={!employeeInfo}
                        className="flex items-center gap-2 px-4 py-3 bg-brand-primary hover:bg-brand-primary/95 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all active:scale-95 shadow-md shadow-brand-primary/10 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Download Attendance Ledger PDF"
                    >
                        <Download className="w-4 h-4" />
                        <span>Download Ledger</span>
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="flex flex-col justify-center items-center h-96 gap-4">
                    <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-primary"></div>
                    <p className="text-brand-muted text-[10px] font-black uppercase tracking-widest animate-pulse">Syncing Ledger...</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
                    {/* Calendar Main View */}
                    <div className="lg:col-span-3">
                        <div className="bg-brand-surface border border-brand-border rounded-2xl p-2 md:p-6 shadow-sm overflow-hidden group">
                            <div className="grid grid-cols-7 mb-2 md:mb-4 text-center">
                                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                                    <div key={day} className="text-brand-muted text-[8px] md:text-[10px] font-black uppercase tracking-widest py-1 md:py-2">{day}</div>
                                ))}
                            </div>
                            <div className="grid grid-cols-7 gap-1 md:gap-2">
                                {renderCalendar()}
                            </div>
                        </div>
                    </div>

                    {/* Stats & Insights Side Panel */}
                    <div className="space-y-6">
                        {/* Summary Insights */}
                        <div className="bg-brand-surface border border-brand-border rounded-2xl p-4 md:p-6 shadow-sm">
                            <div className="flex items-center gap-3 mb-4 md:mb-6">
                                <Sparkles className="w-4 h-4 text-brand-primary" />
                                <h3 className="text-sm font-black text-brand-text tracking-widest uppercase">Monthly Vita</h3>
                            </div>

                            {(() => {
                                const yearMonth = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
                                const monthlyAttendance = Array.isArray(attendance)
                                    ? attendance.filter(r => normalizeDateStr(r.date).startsWith(yearMonth))
                                    : [];
                                const userStr = localStorage.getItem('user');
                                const user = userStr ? JSON.parse(userStr) : null;
                                const matchTarget = getMatchTarget(user, employeeInfo);
                                const daysInMonth = getDaysInMonth(currentDate);
                                const calendarRecords = Array.from({ length: daysInMonth }, (_, i) => getDayStatus(i + 1));

                                const presentCount = monthlyAttendance.filter(r => r.status === 'Present').length;
                                const leaveCount = Math.max(
                                    getApprovedLeaveDatesInMonth(leaves, yearMonth, matchTarget, monthlyAttendance).size,
                                    calendarRecords.filter(r => r?.status === 'Leave').length
                                );
                                const absentCount = calendarRecords.filter(r => r?.status === 'Absent').length;
                                const halfDayCount = monthlyAttendance.filter(r => r.status === 'Half Day').length;
                                const lateCount = monthlyAttendance.filter(r => r.status === 'Late').length;
                                const permissionCount = getApprovedPermissionsInMonth(permissions, yearMonth, matchTarget).length;
                                let sundays = 0;
                                for (let i = 1; i <= daysInMonth; i++) {
                                    if (new Date(currentDate.getFullYear(), currentDate.getMonth(), i).getDay() === 0) sundays++;
                                }

                                return (
                                    <div className="space-y-3">
                                        <div className="flex justify-between items-center p-3 md:p-4 bg-status-approved/5 rounded-xl border border-status-approved/10">
                                            <div className="flex items-center gap-2 md:gap-3">
                                                <div className="p-1.5 md:p-2 bg-status-approved/10 rounded-lg">
                                                    <CheckCircle className="w-3.5 h-3.5 md:w-4 md:h-4 text-status-approved" />
                                                </div>
                                                <span className="text-[10px] md:text-xs font-bold text-brand-text">Present</span>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-status-approved">
                                                {presentCount}
                                            </span>
                                        </div>

                                        <div className="flex justify-between items-center p-3 md:p-4 bg-amber-500/5 rounded-xl border border-amber-500/15">
                                            <div className="flex items-center gap-2 md:gap-3">
                                                <div className="p-1.5 md:p-2 bg-amber-500/10 rounded-lg">
                                                    <Calendar className="w-3.5 h-3.5 md:w-4 md:h-4 text-amber-500" />
                                                </div>
                                                <div>
                                                    <span className="text-[10px] md:text-xs font-bold text-brand-text block">Leaves</span>
                                                    <span className="text-[9px] font-bold text-brand-muted uppercase tracking-wider">Approved</span>
                                                </div>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-amber-500">
                                                {leaveCount}
                                            </span>
                                        </div>

                                        <div className="flex justify-between items-center p-3 md:p-4 bg-status-rejected/5 rounded-xl border border-status-rejected/15">
                                            <div className="flex items-center gap-2 md:gap-3">
                                                <div className="p-1.5 md:p-2 bg-status-rejected/10 rounded-lg">
                                                    <XCircle className="w-3.5 h-3.5 md:w-4 md:h-4 text-status-rejected" />
                                                </div>
                                                <span className="text-[10px] md:text-xs font-bold text-brand-text">Absent</span>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-status-rejected">
                                                {absentCount}
                                            </span>
                                        </div>

                                        <div className="flex justify-between items-center p-3 md:p-4 bg-status-info/5 rounded-xl border border-status-info/15">
                                            <div className="flex items-center gap-2 md:gap-3">
                                                <div className="p-1.5 md:p-2 bg-status-info/10 rounded-lg">
                                                    <Clock className="w-3.5 h-3.5 md:w-4 md:h-4 text-status-info" />
                                                </div>
                                                <span className="text-[10px] md:text-xs font-bold text-brand-text">Half Day</span>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-status-info">
                                                {halfDayCount}
                                            </span>
                                        </div>

                                        <div className="flex justify-between items-center p-3 md:p-4 bg-status-pending/5 rounded-xl border border-status-pending/10">
                                            <div className="flex items-center gap-2 md:gap-3">
                                                <div className="p-1.5 md:p-2 bg-status-pending/10 rounded-lg">
                                                    <Clock className="w-3.5 h-3.5 md:w-4 md:h-4 text-status-pending" />
                                                </div>
                                                <span className="text-[10px] md:text-xs font-bold text-brand-text">Late</span>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-status-pending">
                                                {lateCount}
                                            </span>
                                        </div>

                                        <div className="flex justify-between items-center p-3 md:p-4 bg-indigo-500/5 rounded-xl border border-indigo-500/15">
                                            <div className="flex items-center gap-2 md:gap-3">
                                                <div className="p-1.5 md:p-2 bg-indigo-500/10 rounded-lg">
                                                    <FileCheck className="w-3.5 h-3.5 md:w-4 md:h-4 text-indigo-500" />
                                                </div>
                                                <span className="text-[10px] md:text-xs font-bold text-brand-text">Permissions</span>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-indigo-500">
                                                {permissionCount}
                                            </span>
                                        </div>

                                        <div className="flex justify-between items-center p-3 md:p-4 bg-brand-primary/5 rounded-xl border border-brand-primary/10">
                                            <div className="flex items-center gap-2 md:gap-3">
                                                <div className="p-1.5 md:p-2 bg-brand-primary/10 rounded-lg">
                                                    <Clock className="w-3.5 h-3.5 md:w-4 md:h-4 text-brand-primary" />
                                                </div>
                                                <span className="text-[10px] md:text-xs font-bold text-brand-text">Weekly Off</span>
                                            </div>
                                            <span className="text-xl md:text-2xl font-black text-brand-primary">
                                                {sundays}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>

                        {/* Selected Day Expanded Details */}
                        {selectedDayStats ? (
                            <div className="bg-brand-surface border border-brand-primary/30 rounded-2xl p-4 md:p-6 shadow-md relative overflow-hidden">
                                <div className="absolute top-0 left-0 w-full h-1 bg-brand-primary"></div>
                                <div className="flex items-center gap-4 mb-6">
                                    <div className="h-12 w-12 rounded-xl bg-brand-bg border border-brand-border flex flex-col items-center justify-center">
                                        <span className="text-xs font-black text-brand-primary leading-none">{new Date(selectedDayStats.date).getDate()}</span>
                                        <span className="text-[8px] font-black uppercase text-brand-muted">{new Date(selectedDayStats.date).toLocaleString('default', { month: 'short' })}</span>
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-brand-text tracking-tight uppercase">Day Details</h3>
                                        <p className="text-brand-muted text-[10px] font-bold uppercase">{new Date(selectedDayStats.date).toLocaleDateString('en-US', { weekday: 'long' })}</p>
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    <div className="flex justify-between items-center bg-brand-bg p-3 rounded-xl border border-brand-border">
                                        <span className="text-[10px] font-black text-brand-muted uppercase tracking-widest">Status</span>
                                        <span className={cn(
                                            "text-[10px] font-black uppercase tracking-widest",
                                            selectedDayStats.status === 'Present' ? "text-status-approved" :
                                                selectedDayStats.status === 'Absent' ? "text-status-rejected" :
                                                    selectedDayStats.status === 'Leave' ? "text-amber-500" :
                                                        selectedDayStats.status === 'Permission' ? "text-indigo-500" :
                                                            (selectedDayStats as any).isWeeklyOff || selectedDayStats.status === 'Sunday' ? "text-brand-primary" :
                                                                "text-status-pending"
                                        )}>
                                            {selectedDayStats.status === 'Sunday' ? 'Sunday' : (selectedDayStats as any).isWeeklyOff ? 'Weekly Off' : selectedDayStats.status}
                                            {selectedDayStats.leaveType ? ` (${selectedDayStats.leaveType})` : ''}
                                        </span>
                                    </div>

                                    {Array.isArray(selectedDayStats.permissions) && selectedDayStats.permissions.length > 0 && (
                                        <div className="bg-indigo-500/5 p-3 rounded-xl border border-indigo-500/20 space-y-1">
                                            <span className="text-[9px] font-black text-indigo-500 uppercase tracking-widest block">Approved Permission</span>
                                            {selectedDayStats.permissions.map((p: any, idx: number) => (
                                                <div key={p._id || p.id || idx} className="text-xs font-bold text-brand-text flex items-center justify-between gap-2">
                                                    <span>{p.startTime} - {p.endTime}</span>
                                                    <span className="text-[10px] font-medium text-brand-muted truncate">{p.reason}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="bg-brand-bg p-3 rounded-xl border border-brand-border text-center">
                                            <span className="text-[9px] font-black text-brand-muted uppercase tracking-widest block mb-1">In</span>
                                            <span className="text-xs font-black text-brand-text block">{formatTimeTo12Hour(selectedDayStats.checkIn)}</span>
                                            {selectedDayStats.workMode && (
                                                <span className={cn(
                                                    "text-[8px] font-black uppercase mt-1 inline-block",
                                                    selectedDayStats.workMode === 'Work from Office' ? "text-brand-primary" : "text-[#5b3ae9]"
                                                )}>
                                                    {selectedDayStats.workMode === 'Work from Office' ? 'Office' : 'Remote'}
                                                </span>
                                            )}
                                        </div>
                                        <div className="bg-brand-bg p-3 rounded-xl border border-brand-border text-center">
                                            <span className="text-[9px] font-black text-brand-muted uppercase tracking-widest block mb-1">Out</span>
                                            <span className="text-xs font-black text-brand-text block">{formatTimeTo12Hour(selectedDayStats.checkOut)}</span>
                                            {selectedDayStats.workLocation && (
                                                <span className="text-[8px] font-black text-brand-muted uppercase mt-1 inline-block">
                                                    {selectedDayStats.workLocation}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="bg-brand-primary/5 p-4 rounded-xl border border-brand-primary/10 flex flex-col items-center justify-center">
                                        <span className="text-[9px] font-black text-brand-primary uppercase tracking-widest mb-1">Work Hours</span>
                                        <div className="flex items-baseline gap-1">
                                            <span className="text-3xl font-black text-brand-primary tabular-nums">
                                                {calculateWorkingHours(selectedDayStats.checkIn, selectedDayStats.checkOut, selectedDayStats.workHours)}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="bg-brand-surface border border-brand-border border-dashed rounded-2xl p-8 flex flex-col items-center justify-center text-center h-64">
                                <Inbox className="w-8 h-8 text-brand-muted opacity-20 mb-3" />
                                <h4 className="text-brand-text font-black uppercase text-xs mb-1">No Selection</h4>
                                <p className="text-brand-muted text-[10px] font-medium leading-relaxed italic">Select a date to view detailed records.</p>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default EmployeeAttendance;
