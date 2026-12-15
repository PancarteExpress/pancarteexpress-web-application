import { after, NextResponse } from "next/server";
import { auth } from "@/app/auth";
import { confirmEmailChangeSchema } from "@/lib/auth/auth.schema";
import { authService } from "@/lib/auth/server/auth.service";
import { sendEmailChangedNotice } from "@/lib/auth/server/authEmails";
import { AppError } from "@/lib/errors/appError";
import { errorResponse } from "@/lib/errors/server/toClientError";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(new AppError("unauthorized"), "email-change/confirm");
  }

  try {
    const data = confirmEmailChangeSchema.parse(await req.json());
    const notice = await authService.confirmEmailChange(session.user.id, data);

    // Après la réponse : le changement est fait, l'avis ne doit pas la retarder (ne lève jamais)
    after(() => sendEmailChangedNotice(notice));

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: unknown) {
    return errorResponse(error, "email-change/confirm");
  }
}