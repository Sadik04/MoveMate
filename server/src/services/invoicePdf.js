// Draws the invoice PDF (PB-13): itemised charges, advance paid and balance due.
const { PdfPage, buildPdf } = require('./pdf');

const money = (n) => `Tk ${Math.round(Number(n)).toLocaleString('en-US')}`;
const dateText = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' });
const METHOD = { bkash: 'bKash', nagad: 'Nagad', card: 'Card', cash_on_delivery: 'Cash on delivery' };

function renderInvoicePdf(inv) {
  const p = new PdfPage();
  const BLUE = '#2F6BFF';
  const INK = '#0F1D3D';
  const MUTED = '#6B7593';

  // Header band
  p.rect(0, 0, 595, 110, BLUE);
  p.text('MoveMate', 40, 52, { size: 26, bold: true, color: '#FFFFFF' });
  p.text('Seamless relocation in Dhaka', 40, 72, { size: 10, color: '#DCE6FF' });
  p.text('INVOICE', 555, 50, { size: 22, bold: true, color: '#FFFFFF', align: 'right' });
  p.text(inv.invoiceNo, 555, 70, { size: 11, color: '#FFFFFF', align: 'right' });
  p.text(`Issued ${dateText(inv.issuedAt)}`, 555, 86, { size: 9, color: '#DCE6FF', align: 'right' });

  // Parties
  let y = 145;
  p.text('BILLED TO', 40, y, { size: 8, bold: true, color: MUTED });
  p.text('MOVER', 310, y, { size: 8, bold: true, color: MUTED });
  y += 16;
  p.text(inv.customer.name, 40, y, { size: 12, bold: true, color: INK });
  p.text(inv.agency.name, 310, y, { size: 12, bold: true, color: INK });
  y += 15;
  p.text(inv.customer.phone || '', 40, y, { size: 10, color: INK });
  p.text(inv.agency.phone || '', 310, y, { size: 10, color: INK });
  y += 14;
  p.text(inv.customer.email || '', 40, y, { size: 10, color: MUTED });
  if (inv.agency.verified) p.text('Verified by MoveMate', 310, y, { size: 9, color: '#16A34A' });

  // Move details box
  y += 26;
  p.rect(40, y, 515, 96, '#F4F7FD');
  const row = (label, value, x, yy) => {
    p.text(label, x, yy, { size: 8, bold: true, color: MUTED });
    p.text(value, x, yy + 13, { size: 10, color: INK });
  };
  row('BOOKING', inv.bookingNo, 56, y + 20);
  row('MOVE DATE', `${dateText(inv.moveDate)} at ${inv.moveTime}`, 200, y + 20);
  row('COMPLETED', inv.completedAt ? dateText(inv.completedAt) : '-', 400, y + 20);
  row('FROM', inv.pickup, 56, y + 56);
  row('TO', inv.dropoff, 300, y + 56);
  y += 96 + 12;
  p.text(`${inv.homeType} - ${inv.loadM3} m3 - ${inv.crewSize} packers${inv.truck ? ` - truck ${inv.truck}` : ''}${inv.driver ? ` - driver ${inv.driver}` : ''}`, 40, y + 4, { size: 9, color: MUTED });

  // Line items
  y += 30;
  p.text('DESCRIPTION', 40, y, { size: 8, bold: true, color: MUTED });
  p.text('AMOUNT', 555, y, { size: 8, bold: true, color: MUTED, align: 'right' });
  y += 8;
  p.line(40, y, 555, y, '#C9D1E3');
  for (const item of inv.lineItems) {
    y += 20;
    p.text(item.label, 40, y, { size: 10, color: INK });
    p.text(item.amount < 0 ? `- ${money(-item.amount)}` : money(item.amount), 555, y, { size: 10, color: INK, align: 'right' });
    y += 8;
    p.line(40, y, 555, y);
  }

  // Totals
  y += 26;
  const total = (label, value, opts = {}) => {
    p.text(label, 380, y, { size: opts.size || 10, bold: opts.bold, color: opts.color || INK });
    p.text(value, 555, y, { size: opts.size || 10, bold: opts.bold, color: opts.color || INK, align: 'right' });
    y += opts.gap || 18;
  };
  total('Total', money(inv.total), { bold: true, size: 12, gap: 20 });
  total(`Advance paid${inv.payment ? ` (${METHOD[inv.payment.method] || inv.payment.method})` : ''}`, `- ${money(inv.advancePaid)}`, { color: '#16A34A' });
  p.rect(370, y - 6, 185, 30, inv.balanceDue > 0 ? '#FFF7ED' : '#ECFDF3');
  y += 13;
  total('Balance due', money(inv.balanceDue), { bold: true, size: 13, color: inv.balanceDue > 0 ? '#C2410C' : '#166534' });

  if (inv.payment?.transactionId) {
    p.text(`Payment reference ${inv.payment.transactionId}${inv.payment.cardLast4 ? ` - card ending ${inv.payment.cardLast4}` : ''}`, 40, y + 10, { size: 9, color: MUTED });
  }

  // Footer
  p.line(40, 770, 555, 770, '#C9D1E3');
  p.paragraph('Prices in Bangladeshi Taka (BDT). The total is the price agreed when booking: the estimate plus the agency\'s own rate. '
    + 'Balance due is paid to the mover on delivery. Questions? Contact the mover above or support@movemate.com.', 40, 786, 515, { size: 8, color: MUTED });
  p.text('MoveMate - CSE327.4 Software Engineering project', 297, 828, { size: 7, color: '#9AA3B8', align: 'center' });

  return buildPdf([p], { title: `MoveMate invoice ${inv.invoiceNo}` });
}

module.exports = { renderInvoicePdf };
