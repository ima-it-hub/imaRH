import { ConvexHttpClient } from "convex/browser";
import { NextRequest, NextResponse } from "next/server";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { mailConfigured, sendMail } from "@/lib/mail";
import { paymentReceiptEmail } from "@/lib/paymentReceiptEmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!convexUrl) {
    return NextResponse.json(
      { error: "NEXT_PUBLIC_CONVEX_URL manquant" },
      { status: 500 }
    );
  }

  let body: { token?: string; orderId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 });
  }

  const token = body.token?.trim();
  const orderId = body.orderId?.trim();
  if (!token || !orderId) {
    return NextResponse.json(
      { error: "token et orderId sont requis" },
      { status: 400 }
    );
  }

  if (!mailConfigured()) {
    return NextResponse.json(
      {
        error:
          "SMTP non configuré. Ajoutez SMTP_HOST, SMTP_USER et SMTP_PASS (expéditeur rh@ima.dz).",
      },
      { status: 503 }
    );
  }

  try {
    const client = new ConvexHttpClient(convexUrl);
    const payload = await client.query(api.finances.receiptEmailPayload, {
      token,
      orderId: orderId as Id<"paymentOrders">,
    });
    const email = paymentReceiptEmail(payload);
    await sendMail({
      to: payload.employeeEmail,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Envoi du reçu échoué";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
