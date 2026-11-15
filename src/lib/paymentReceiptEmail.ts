import { moneyDZD, paymentTypeLabel } from "@/lib/format";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatStamp(timestamp: number) {
  return new Date(timestamp).toLocaleString("fr-DZ", {
    timeZone: "Africa/Algiers",
  });
}

export function paymentReceiptEmail(args: {
  receiptReference: string;
  employeeName: string;
  employeeEmail: string;
  type: string;
  amount: number;
  requestedAt: number;
  disbursedAt?: number;
  confirmedAt: number;
}) {
  const typeLabel = paymentTypeLabel(args.type);
  const amount = moneyDZD(args.amount);
  const requested = formatStamp(args.requestedAt);
  const remitted = formatStamp(args.disbursedAt ?? args.confirmedAt);
  const confirmed = formatStamp(args.confirmedAt);

  const subject = `Reçu de paiement ${args.receiptReference} — ${amount}`;
  const text = [
    `Bonjour ${args.employeeName},`,
    "",
    "Veuillez trouver ci-dessous le reçu de paiement confirmé.",
    "",
    `Référence : ${args.receiptReference}`,
    `Type : ${typeLabel}`,
    `Montant : ${amount}`,
    `Date de la demande : ${requested}`,
    `Date de remise : ${remitted}`,
    `Réception confirmée le : ${confirmed}`,
    "",
    "IMA Plomberie — RH",
    "rh@ima.dz",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="fr">
<body style="margin:0;padding:24px;background:#f5f5f7;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
    <div style="background:#0088E8;color:#fff;padding:20px 24px;">
      <p style="margin:0;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;opacity:.85;">IMA Plomberie RH</p>
      <h1 style="margin:8px 0 0;font-size:22px;">Reçu de paiement</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;">Bonjour ${escapeHtml(args.employeeName)},</p>
      <p style="margin:0 0 16px;">Votre réception a bien été confirmée. Voici le reçu correspondant.</p>
      <p style="margin:0 0 16px;color:#71717a;font-size:13px;">Référence : <strong style="color:#18181b;">${escapeHtml(args.receiptReference)}</strong></p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;color:#71717a;">Employé</td><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;text-align:right;">${escapeHtml(args.employeeName)}</td></tr>
        <tr><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;color:#71717a;">Email</td><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;text-align:right;">${escapeHtml(args.employeeEmail)}</td></tr>
        <tr><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;color:#71717a;">Type</td><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;text-align:right;">${escapeHtml(typeLabel)}</td></tr>
        <tr><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;color:#71717a;">Montant reçu</td><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;text-align:right;font-weight:700;">${escapeHtml(amount)}</td></tr>
        <tr><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;color:#71717a;">Date de la demande</td><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;text-align:right;">${escapeHtml(requested)}</td></tr>
        <tr><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;color:#71717a;">Date de remise</td><td style="padding:8px 0;border-bottom:1px solid #f4f4f5;text-align:right;">${escapeHtml(remitted)}</td></tr>
        <tr><td style="padding:8px 0;color:#71717a;">Réception confirmée le</td><td style="padding:8px 0;text-align:right;">${escapeHtml(confirmed)}</td></tr>
      </table>
      <p style="margin:20px 0 0;font-size:12px;color:#a1a1aa;">Ce message a été envoyé automatiquement depuis rh@ima.dz.</p>
    </div>
  </div>
</body>
</html>`;

  return { subject, text, html };
}
