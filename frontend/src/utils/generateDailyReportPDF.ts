import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import logo from '../assets/forge india logo.jpg';
import { normalizeDateStr } from './attendanceUtils';

export interface DailyReportRow {
    date: string;
    employeeName: string;
    employeeId?: string;
    projectName?: string;
    type: string;
    description: string;
    priority: string;
    status: string;
}

export interface DailyReportPDFOptions {
    title?: string;
    fromDate: string;
    toDate: string;
    employeeScope: string;
    rows: DailyReportRow[];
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

export const filterTasksByDateRange = <T extends { date?: string }>(
    items: T[],
    fromDate: string,
    toDate: string
): T[] => {
    if (!Array.isArray(items)) return [];
    const from = normalizeDateStr(fromDate);
    const to = normalizeDateStr(toDate);

    return items
        .filter((item) => {
            const d = normalizeDateStr(item?.date);
            if (!d) return false;
            if (from && d < from) return false;
            if (to && d > to) return false;
            return true;
        })
        .sort((a, b) => normalizeDateStr(a.date).localeCompare(normalizeDateStr(b.date)));
};

/**
 * Generates and downloads a landscape A4 PDF for Daily Reports across the selected date range.
 */
export const generateDailyReportPDF = async ({
    title = 'Daily Work & Activity Report',
    fromDate,
    toDate,
    employeeScope,
    rows,
    generatedAt = new Date()
}: DailyReportPDFOptions) => {
    const doc = new jsPDF('l', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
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

    const rangeLabel = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`;

    // Report Badge on top-right
    doc.setFillColor(15, 36, 62);
    doc.roundedRect(pageWidth - 74, 10, 62, 19, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('DAILY REPORT', pageWidth - 43, 17, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(rangeLabel, pageWidth - 43, 23.5, { align: 'center' });

    // Separator line
    doc.setDrawColor(15, 36, 62);
    doc.setLineWidth(0.4);
    doc.line(12, 32, pageWidth - 12, 32);

    // --- 2. METADATA BAR ---
    doc.setFontSize(8.5);
    doc.setTextColor(40, 40, 40);

    doc.setFont('helvetica', 'bold');
    doc.text('Report Title:', 12, 38);
    doc.setFont('helvetica', 'normal');
    doc.text(title, 34, 38);

    doc.setFont('helvetica', 'bold');
    doc.text('Date Range:', 106, 38);
    doc.setFont('helvetica', 'normal');
    doc.text(rangeLabel, 127, 38);

    doc.setFont('helvetica', 'bold');
    doc.text('Employee Scope:', 182, 38);
    doc.setFont('helvetica', 'normal');
    doc.text((employeeScope || 'All Employees').slice(0, 24), 210, 38);

    doc.setFont('helvetica', 'bold');
    doc.text('Generated:', 12, 43);
    doc.setFont('helvetica', 'normal');
    doc.text(`${generatedDateStr}, ${generatedTimeStr}`, 34, 43);

    // --- 3. SUMMARY METRIC CARDS ---
    const totalEntries = rows.length;
    const completedCount = rows.filter((r) => r.status === 'Completed').length;
    const inProgressCount = rows.filter((r) => r.status === 'In Progress').length;
    const pendingCount = rows.filter((r) => r.status === 'Pending').length;
    const daysCovered = new Set(rows.map((r) => r.date).filter(Boolean)).size;

    const summaryCards = [
        { label: 'Total Entries', value: String(totalEntries) },
        { label: 'Days Covered', value: String(daysCovered) },
        { label: 'Completed', value: String(completedCount) },
        { label: 'In Progress', value: String(inProgressCount) },
        { label: 'Pending', value: String(pendingCount) }
    ];

    const cardWidth = (pageWidth - 24 - 16) / summaryCards.length;
    summaryCards.forEach((card, idx) => {
        const x = 12 + idx * (cardWidth + 4);
        doc.setFillColor(246, 248, 252);
        doc.setDrawColor(218, 224, 234);
        doc.roundedRect(x, 47, cardWidth, 13, 1.5, 1.5, 'FD');

        doc.setTextColor(100, 110, 125);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.text(card.label.toUpperCase(), x + 3, 52);

        doc.setTextColor(15, 36, 62);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text(card.value, x + 3, 57.5);
    });

    // --- 4. DAILY REPORT TABLE ---
    const body = rows.map((row, idx) => [
        String(idx + 1),
        row.date || '-',
        row.employeeName || 'Unknown',
        row.projectName || '-',
        row.type || 'Report',
        row.description || '-',
        row.priority || 'Medium',
        row.status || 'Pending'
    ]);

    autoTable(doc, {
        head: [['#', 'Date', 'Employee', 'Project', 'Type', 'Task / Work Description', 'Priority', 'Status']],
        body,
        startY: 65,
        margin: { left: 12, right: 12, bottom: 16 },
        styles: {
            font: 'helvetica',
            fontSize: 8,
            cellPadding: 2.5,
            textColor: [40, 40, 40],
            valign: 'middle'
        },
        headStyles: {
            fillColor: [15, 36, 62],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8
        },
        alternateRowStyles: {
            fillColor: [248, 250, 252]
        },
        columnStyles: {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 24 },
            2: { cellWidth: 40 },
            3: { cellWidth: 34 },
            4: { cellWidth: 24 },
            5: { cellWidth: 97 },
            6: { cellWidth: 20, halign: 'center' },
            7: { cellWidth: 24, halign: 'center' }
        },
        didDrawPage: (data) => {
            doc.setFontSize(7.5);
            doc.setTextColor(130, 130, 130);
            doc.text(
                'Forge India Connect Pvt. Ltd. — System Generated Daily Activity Report',
                12,
                pageHeight - 8
            );
            doc.text(
                `Page ${data.pageNumber}`,
                pageWidth - 12,
                pageHeight - 8,
                { align: 'right' }
            );
        }
    });

    const safeScope = (employeeScope || 'All_Employees').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeRange = fromDate === toDate ? fromDate : `${fromDate}_to_${toDate}`;
    doc.save(`Daily_Report_${safeScope}_${safeRange}.pdf`);
};

