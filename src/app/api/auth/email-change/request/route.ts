import { NextResponse } from "next/server";
import { auth } from "@/app/auth";
import { requestEmailChangeSchema } from "@/lib/auth/auth.schema";
import { authService } from "@/lib/auth/server/auth.service";
import { AppError } from "@/lib/errors/appError";
import { errorResponse } from "@/lib/errors/server/toClientError";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(new AppError("unauthorized"), "email-change/request");
  }

  try {
    const data = requestEmailChangeSchema.parse(await req.json());
    await authService.requestEmailChange(session.user.id, data);
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: unknown) {
    return errorResponse(error, "email-change/request");
  }
}