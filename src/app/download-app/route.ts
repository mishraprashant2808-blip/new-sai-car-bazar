import { NextResponse } from "next/server";

const APK_RELEASE_URL =
  "https://github.com/mishraprashant2808-blip/new-sai-car-bazar/releases/latest/download/NewSaiCarBazar.apk";

export async function GET() {
  return NextResponse.redirect(APK_RELEASE_URL, 302);
}
