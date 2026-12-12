import PDFDocument from 'pdfkit';

export function generateInvoicePdfBuffer(payment, user) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc
      .fillColor('#f97316')
      .fontSize(22)
      .font('Helvetica-Bold')
      .text('StackOverflow Community', 50, 50);

    doc
      .fillColor('#64748b')
      .fontSize(10)
      .font('Helvetica')
      .text('Developer Q&A, Social Feed & Membership Platform', 50, 78);

    doc
      .fillColor('#0f172a')
      .fontSize(18)
      .font('Helvetica-Bold')
      .text('TAX INVOICE', 400, 50, { align: 'right' });

    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#475569')
      .text(`Invoice #: ${payment.invoice_number}`, 350, 75, { align: 'right' })
      .text(`Date: ${new Date(payment.created_at).toLocaleDateString('en-IN')}`, 350, 90, { align: 'right' })
      .text(`Status: ${payment.status.toUpperCase()}`, 350, 105, { align: 'right' });

    doc.moveTo(50, 130).lineTo(545, 130).strokeColor('#e2e8f0').stroke();

    // Billed To
    doc
      .fillColor('#0f172a')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text('Billed To:', 50, 148);

    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#334155')
      .text(payment.billing_name || user?.full_name || user?.username, 50, 165)
      .text(payment.billing_email || user?.email || '', 50, 180)
      .text(payment.billing_address || user?.location || 'India', 50, 195);

    doc
      .fillColor('#0f172a')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text('Payment Details:', 320, 148);

    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#334155')
      .text(`Gateway: ${payment.provider.toUpperCase()}`, 320, 165)
      .text(`Order ID: ${payment.provider_order_id}`, 320, 180)
      .text(`Payment ID: ${payment.provider_payment_id}`, 320, 195);

    // Table header
    const tableTop = 245;
    doc.rect(50, tableTop, 495, 26).fill('#f1f5f9');
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('Subscription Plan & Period', 60, tableTop + 8)
      .text('Qty', 340, tableTop + 8)
      .text('Amount (INR)', 440, tableTop + 8, { align: 'right', width: 95 });

    const periodText = `${new Date(payment.period_start).toLocaleDateString('en-IN')} - ${new Date(
      payment.period_end
    ).toLocaleDateString('en-IN')}`;

    const rowY = tableTop + 38;
    doc
      .font('Helvetica-Bold')
      .fillColor('#0f172a')
      .text(`${payment.plan_name} (Monthly Membership)`, 60, rowY);
    doc
      .font('Helvetica')
      .fillColor('#64748b')
      .fontSize(9)
      .text(`Active Period: ${periodText}`, 60, rowY + 15);
    doc
      .fillColor('#0f172a')
      .fontSize(10)
      .text('1', 345, rowY)
      .text(`INR ${payment.amount_inr}.00`, 440, rowY, { align: 'right', width: 95 });

    doc.moveTo(50, rowY + 42).lineTo(545, rowY + 42).strokeColor('#e2e8f0').stroke();

    // Total
    const totalY = rowY + 58;
    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#0f172a')
      .text('Total Paid:', 340, totalY)
      .fillColor('#ea580c')
      .text(`INR ${payment.amount_inr}.00`, 430, totalY, { align: 'right', width: 105 });

    // Footer
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#64748b')
      .text(
        'This is a computer-generated invoice for your StackOverflow Community membership.',
        50,
        740,
        { align: 'center', width: 495 }
      );

    doc.end();
  });
}
