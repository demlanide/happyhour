import { NextResponse } from "next/server";
import { authEnabled } from "@/auth";

export async function GET() {
  return NextResponse.json({ authEnabled });
}
