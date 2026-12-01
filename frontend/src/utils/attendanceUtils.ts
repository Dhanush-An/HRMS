/**
 * Shared attendance, approved-leave, and approved-permission helpers
 * used across Admin/BM/HR/Employee attendance views and PDF generation.
 */

export const normalizeDateStr = (value?: string): string => {
    if (!value) return '';
    const trimmed = String(value).trim();
    const ymdMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (ymdMatch) {
        return `${ymdMatch[1]}-${ymdMatch[2].padStart(2, '0')}-${ymdMatch[3].padStart(2, '0')}`;
    }
    const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmyMatch) {
        return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    }
    return trimmed.slice(0, 10);
};

export const parseDateOnly = (dateStr?: string): Date | null => {
    const normalized = normalizeDateStr(dateStr);
    const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    const day = parseInt(match[3], 10);
    return new Date(year, month, day);
};

export const formatDateOnly = (year: number, monthIndex: number, day: number): string =>
    `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

export const isSundayDate = (dateStr?: string): boolean => {
    const parsed = parseDateOnly(dateStr);
    return parsed ? parsed.getDay() === 0 : false;
};

export const getEmployeeIdentifiers = (emp: any): string[] => {
    if (!emp) return [];
    const raw = [
        emp.employeeId,
        emp.id,
        emp._id ? String(emp._id) : undefined,
        emp.email,
        emp.username,
    ];
    const unique = new Set<string>();
    raw.forEach((val) => {
        if (val !== undefined && val !== null) {
            const s = String(val).trim();
            if (s) unique.add(s);
        }
    });
    return Array.from(unique);
};

export const buildKnownEmployeeIdSet = (employees: any[]): Set<string> => {
    const known = new Set<string>();
    if (!Array.isArray(employees)) return known;
    employees.forEach((emp) => {
        getEmployeeIdentifiers(emp).forEach((id) => known.add(id.toLowerCase()));
    });
    return known;
};

export const matchesEmployeeRecord = (
    record: any,
    emp: any,
    knownIds?: Set<string>
): boolean => {
    if (!record || !emp) return false;
    const keys = getEmployeeIdentifiers(emp).map((k) => k.toLowerCase());
    const recId = record.employeeId !== undefined && record.employeeId !== null
        ? String(record.employeeId).trim().toLowerCase()
        : '';

    if (recId && keys.includes(recId)) {
        return true;
    }

    const canMatchByName = !recId || !knownIds || !knownIds.has(recId);
    if (canMatchByName && record.employeeName && emp.name) {
        return String(record.employeeName).trim().toLowerCase() === String(emp.name).trim().toLowerCase();
    }

    return false;
};

const isApprovedStatus = (status?: string): boolean =>
    String(status || '').trim().toLowerCase() === 'approved';

export const findApprovedLeaveForDate = (
    dateStr: string,
    leaves: any[],
    emp?: any,
    knownIds?: Set<string>
): any | null => {
    if (!dateStr || !Array.isArray(leaves)) return null;
    const target = normalizeDateStr(dateStr);
    if (!target) return null;

    return (
        leaves.find((l) => {
            if (!l || !isApprovedStatus(l.status)) return false;
            if (emp && !matchesEmployeeRecord(l, emp, knownIds)) return false;
            const start = normalizeDateStr(l.startDate);
            const end = normalizeDateStr(l.endDate || l.startDate);
            return Boolean(start && end && target >= start && target <= end);
        }) || null
    );
};

export const findApprovedPermissionsForDate = (
    dateStr: string,
    permissions: any[],
    emp?: any,
    knownIds?: Set<string>
): any[] => {
    if (!dateStr || !Array.isArray(permissions)) return [];
    const target = normalizeDateStr(dateStr);
    if (!target) return [];

    return permissions.filter((p) => {
        if (!p || !isApprovedStatus(p.status)) return false;
        if (emp && !matchesEmployeeRecord(p, emp, knownIds)) return false;
        return normalizeDateStr(p.date) === target;
    });
};

export const getApprovedLeaveDatesInMonth = (
    leaves: any[],
    monthStr: string,
    emp?: any,
    attendanceRecords: any[] = [],
    knownIds?: Set<string>
): Set<string> => {
    const leaveDates = new Set<string>();
    const match = monthStr.match(/^(\d{4})-(\d{2})$/);
    if (!match) return leaveDates;

    const year = parseInt(match[1], 10);
    const monthIndex = parseInt(match[2], 10) - 1;
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const monthStart = formatDateOnly(year, monthIndex, 1);
    const monthEnd = formatDateOnly(year, monthIndex, daysInMonth);

    // Dates where employee actually worked (Present, Late, Half Day) take precedence over synthetic leave
    const workedDates = new Set<string>();
    if (Array.isArray(attendanceRecords)) {
        attendanceRecords.forEach((r) => {
            if (!r) return;
            if (emp && !matchesEmployeeRecord(r, emp, knownIds)) return;
            const d = normalizeDateStr(r.date);
            if (!d.startsWith(monthStr)) return;
            if (r.status === 'Leave') {
                leaveDates.add(d);
            } else if (r.status === 'Present' || r.status === 'Late' || r.status === 'Half Day') {
                workedDates.add(d);
            }
        });
    }

    if (Array.isArray(leaves)) {
        leaves.forEach((l) => {
            if (!l || !isApprovedStatus(l.status)) return;
            if (emp && !matchesEmployeeRecord(l, emp, knownIds)) return;
            const start = normalizeDateStr(l.startDate);
            const end = normalizeDateStr(l.endDate || l.startDate);
            if (!start || !end) return;

            const clampedStart = start > monthStart ? start : monthStart;
            const clampedEnd = end < monthEnd ? end : monthEnd;
            if (clampedStart > clampedEnd) return;

            const isSingleDay = start === end;
            const startDay = parseInt(clampedStart.slice(8, 10), 10);
            const endDay = parseInt(clampedEnd.slice(8, 10), 10);
            for (let day = startDay; day <= endDay; day++) {
                const dateObj = new Date(year, monthIndex, day);
                if (!isSingleDay && dateObj.getDay() === 0) continue; // Skip Weekly Off (Sunday) on multi-day spans
                const dateStr = formatDateOnly(year, monthIndex, day);
                if (!workedDates.has(dateStr)) {
                    leaveDates.add(dateStr);
                }
            }
        });
    }

    return leaveDates;
};

export const getApprovedPermissionsInMonth = (
    permissions: any[],
    monthStr: string,
    emp?: any,
    knownIds?: Set<string>
): any[] => {
    if (!Array.isArray(permissions) || !monthStr) return [];
    return permissions.filter((p) => {
        if (!p || !isApprovedStatus(p.status)) return false;
        if (emp && !matchesEmployeeRecord(p, emp, knownIds)) return false;
        return normalizeDateStr(p.date).startsWith(monthStr);
    });
};

