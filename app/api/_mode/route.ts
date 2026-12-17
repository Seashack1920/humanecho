import { NextResponse } from 'next/server'

// TEMPORARY DIAGNOSTIC — echoes the launch-gate env vars as the server actually
// sees them at runtime, to confirm whether LAUNCH_MODE is set in production.
// Remove this route once the gate is verified. Values are mode flags, not secrets.
export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json({
    launch_mode: process.env.LAUNCH_MODE ?? null,
    public_launch_mode: process.env.NEXT_PUBLIC_LAUNCH_MODE ?? null,
    node_env: process.env.NODE_ENV ?? null,
  })
}
