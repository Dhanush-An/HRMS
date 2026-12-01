import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import logo from '../assets/forge india logo.jpg';

export interface MonthlyEmployeeReportRow {
    employeeId: string;
    name: string;
    department: string;
    branchName: string;
    status: string;
    presentDays: number;
    halfDays: number;
    lateDays: number;
    absentDays: number;
    totalAttendanceHours: number;
    leavesTotal: number;
    leavesApproved: number;
    leavesPending: number;
    emergencyLeaves: number;
    permissionsTotal: number;
    permissionsApproved: number;
    permissionsPending: number;
    configuredGross: number;
    netSalary: number | null;
    bonus: number;
    deductions: number;
    payrollProcessed: boolean;
    tasksCompleted: number;
    tasksTotal: number;
}

export interface MonthlyReportPDFOptions {
    monthLabel: string;
    year: number;
    branchFilter: string;
    rows: MonthlyEmployeeReportRow[];
    generatedAt?: Date;
}

const loadImage = (url: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.onload = () => resolve(img);
        img.onerror = (e) => reject(e);
        img.src = url;
    });
};

const formatCurrency = (amount: number): string => {
    return `Rs. ${Math.round(amount).toLocaleString('en-IN')}`;
};

/**
 * Generates and downloads a formatted landscape A4 PDF for the Monthly All Employee Report
 * matching the filtered records currently displayed on the dashboard.
 */
export const generateMonthlyReportPDF = async ({
    monthLabel,
    year,
    branchFilter,
    rows,
    generatedAt = new Date()
}: MonthlyReportPDFOptions) => {
    const doc = new jsPDF('l', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const generatedDateStr = generatedAt.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
    const generatedTimeStr = generatedAt.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    });

    // --- 1. COMPANY HEADER ---
    try {
        const img = await loadImage(logo);
        doc.addImage(img, 'JPEG', 12, 10, 18, 18);
    } catch {
        doc.setTextColor(11, 59, 96);
        doc.setFont('helvetica', 'bolditalic');
        doc.setFontSize(22);
        doc.text('FiC', 12, 21);
    }

    doc.setTextColor(15, 36, 62);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('FORGE INDIA CONNECT PVT. LTD.', pageWidth / 2, 15, { align: 'center' });

    doc.setTextColor(80, 80, 80);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
        '1st & 2nd Floor, No 62, 11th Block, Marilingappa Extension, Nagarbhavi, Bengaluru, Karnataka - 560072',
        pageWidth / 2,
        20,
        { align: 'center' }
    );
    doc.setTextColor(110, 110, 110);
    doc.setFontSize(7.5);
    doc.text(
        'Email: hr@forgeindiaconnect.com   |   Website: www.forgeindiaconnect.com   |   Phone: +91 6369406416',
        pageWidth / 2,
        24.5,
        { align: 'center' }
    );

    // Report Badge on top-right
    doc.setFillColor(15, 36, 62);
    doc.roundedRect(pageWidth - 68, 10, 56, 19, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('MONTHLY REPORT', pageWidth - 40, 17, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`${monthLabel} ${year}`, pageWidth - 40, 23.5, { align: 'center' });

    // Separator line
    doc.setDrawColor(15, 36, 62);
    doc.setLineWidth(0.4);
    doc.line(12, 32, pageWidth - 12, 32);

    // --- 2. REPORT METADATA BAR ---
    doc.setFontSize(8.5);
    doc.setTextColor(40, 40, 40);

    doc.setFont('helvetica', 'bold');
    doc.text('Report Title:', 12, 38);
    doc.setFont('helvetica', 'normal');
    doc.text('All Employee Monthly Report', 34, 38);

    doc.setFont('helvetica', 'bold');
    doc.text('Period:', 96, 38);
    doc.setFont('helvetica', 'normal');
    doc.text(`${monthLabel} ${year}`, 110, 38);

    doc.setFont('helvetica', 'bold');
    doc.text('Branch Scope:', 148, 38);
    doc.setFont('helvetica', 'normal');
    doc.text(branchFilter || 'All Branches', 173, 38);

    doc.setFont('helvetica', 'bold');
    doc.text('Generated On:', 224, 38);
    doc.setFont('helvetica', 'normal');
    doc.text(`${generatedDateStr}, ${generatedTimeStr}`, 248, 38);

    // --- 3. SUMMARY METRIC CARDS ---
    const totalEmployees = rows.length;
    const totalPresent = rows.reduce((sum, r) => sum + r.presentDays + r.lateDays, 0);
    const totalApprovedLeaves = rows.reduce((sum, r) => sum + r.leavesApproved, 0);
    const totalEmergencyLeaves = rows.reduce((sum, r) => sum + r.emergencyLeaves, 0);
    const totalApprovedPermissions = rows.reduce((sum, r) => sum + r.permissionsApproved, 0);
    const totalNetSalary = rows.reduce((sum, r) => sum + (r.netSalary !== null ? r.netSalary : r.configuredGross), 0);

    const summaryCards = [
        { label: 'Employees', value: String(totalEmployees) },
        { label: 'Present / Late Days', value: String(totalPresent) },
        { label: 'Approved Leaves', value: `${totalApprovedLeaves} (${totalEmergencyLeaves} Emerg)` },
        { label: 'Approved Permissions', value: String(totalApprovedPermissions) },
        { label: 'Total Payroll / Gross', value: formatCurrency(totalNetSalary) }
    ];

    const cardGap = 4;
    const usableW = pageWidth - 24;
    const cardW = (usableW - cardGap * (summaryCards.length - 1)) / summaryCards.length;
    const cardY = 42;
    const cardH = 14;

    summaryCards.forEach((card, idx) => {
        const x = 12 + idx * (cardW + cardGap);
        doc.setFillColor(244, 247, 252);
        doc.setDrawColor(214, 224, 238);
        doc.roundedRect(x, cardY, cardW, cardH, 1.5, 1.5, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(card.label.toUpperCase(), x + 3, cardY + 5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(15, 36, 62);
        doc.text(card.value, x + 3, cardY + 11.2);
    });

    // --- 4. DATA TABLE ---
    const tableBody = rows.map((row, idx) => {
        const leaveSummary = row.emergencyLeaves > 0
            ? `${row.leavesApproved}/${row.leavesTotal} (${row.emergencyLeaves} Emerg)`
            : `${row.leavesApproved}/${row.leavesTotal}`;
        const permissionSummary = `${row.permissionsApproved}/${row.permissionsTotal}`;
        const attendanceSummary = `P:${row.presentDays} H:${row.halfDays} L:${row.lateDays} A:${row.absentDays}`;
        const netDisplay = row.netSalary !== null ? formatCurrency(row.netSalary) : 'Not Processed';

        return [
            String(idx + 1),
            row.employeeId || '-',
            row.status && row.status !== 'Active' ? `${row.name} (${row.status})` : row.name,
            `${row.department || '-'}\n${row.branchName || '-'}`,
            attendanceSummary,
            `${row.totalAttendanceHours.toFixed(1)}h`,
            leaveSummary,
            permissionSummary,
            `${row.tasksCompleted}/${row.tasksTotal}`,
            formatCurrency(row.configuredGross),
            netDisplay
        ];
    });

    const totalHours = rows.reduce((sum, r) => sum + r.totalAttendanceHours, 0);
    const totalLeavesAll = rows.reduce((sum, r) => sum + r.leavesTotal, 0);
    const totalPermsAll = rows.reduce((sum, r) => sum + r.permissionsTotal, 0);
    const totalTasksDone = rows.reduce((sum, r) => sum + r.tasksCompleted, 0);
    const totalTasksAll = rows.reduce((sum, r) => sum + r.tasksTotal, 0);
    const totalGross = rows.reduce((sum, r) => sum + r.configuredGross, 0);
    const processedRows = rows.filter(r => r.netSalary !== null);
    const totalProcessedNet = processedRows.reduce((sum, r) => sum + (r.netSalary || 0), 0);

    autoTable(doc, {
        startY: 60,
        margin: { left: 12, right: 12, bottom: 16 },
        head: [[
            '#',
            'Emp ID',
            'Employee Name',
            'Dept / Branch',
            'Attendance',
            'Hours',
            'Leaves (Appr/Tot)',
            'Perm (Appr/Tot)',
            'Tasks',
            'Monthly Gross',
            'Net Paid'
        ]],
        body: tableBody,
        foot: [[
            '',
            '',
            `Totals (${rows.length} Employees)`,
            '',
            `P:${rows.reduce((s, r) => s + r.presentDays, 0)} H:${rows.reduce((s, r) => s + r.halfDays, 0)} L:${rows.reduce((s, r) => s + r.lateDays, 0)} A:${rows.reduce((s, r) => s + r.absentDays, 0)}`,
            `${totalHours.toFixed(1)}h`,
            `${totalApprovedLeaves}/${totalLeavesAll} (${totalEmergencyLeaves} Emerg)`,
            `${totalApprovedPermissions}/${totalPermsAll}`,
            `${totalTasksDone}/${totalTasksAll}`,
            formatCurrency(totalGross),
            processedRows.length > 0 ? formatCurrency(totalProcessedNet) : 'Not Processed'
        ]],
        styles: {
            font: 'helvetica',
            fontSize: 7.5,
            cellPadding: 2.5,
            textColor: [30, 41, 59],
            valign: 'middle'
        },
        headStyles: {
            fillColor: [15, 36, 62],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 7.5
        },
        footStyles: {
            fillColor: [226, 232, 240],
            textColor: [15, 36, 62],
            fontStyle: 'bold',
            fontSize: 7.5
        },
        alternateRowStyles: {
            fillColor: [248, 250, 252]
        },
        columnStyles: {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 30 },
            2: { cellWidth: 34, fontStyle: 'bold' },
            3: { cellWidth: 32 },
            4: { cellWidth: 38 },
            5: { cellWidth: 16, halign: 'right' },
            6: { cellWidth: 30 },
            7: { cellWidth: 23, halign: 'center' },
            8: { cellWidth: 16, halign: 'center' },
            9: { cellWidth: 23, halign: 'right' },
            10: { cellWidth: 22, halign: 'right', fontStyle: 'bold' }
        },
        didDrawPage: () => {
            const pageCount = doc.getNumberOfPages();
            const currentPage = doc.getCurrentPageInfo().pageNumber;
            const pageHeight = doc.internal.pageSize.getHeight();

            doc.setFontSize(7.5);
            doc.setTextColor(120, 130, 145);
            doc.text(
                'Forge India Connect Pvt. Ltd. — Confidential HR Report',
                12,
                pageHeight - 8
            );
            doc.text(
                `Page ${currentPage} of ${pageCount}`,
                pageWidth - 12,
                pageHeight - 8,
                { align: 'right' }
            );
        }
    });

    const fileMonth = monthLabel.toLowerCase().replace(/\s+/g, '_');
    doc.save(`monthly_employee_report_${fileMonth}_${year}.pdf`);
};

