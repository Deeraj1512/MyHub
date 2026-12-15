import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/settings — current settings (token never sent back in full)
export async function GET() {
  const s = await db.setting.findUnique({ where: { id: 'main' } })
  const token = s?.githubToken?.trim() ?? ''
  return NextResponse.json({
    hasToken: token.length > 0,
    hint: token ? `saved (ends in ${token.slice(-4)})` : 'not set',
  })
}

// PUT /api/settings — save or clear the GitHub token
export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as { token?: string }
    const token = (body.token ?? '').trim()
    await db.setting.upsert({
      where: { id: 'main' },
      update: { githubToken: token || null },
      create: { id: 'main', githubToken: token || null },
    })
    return NextResponse.json({
      ok: true,
      hasToken: token.length > 0,
      hint: token ? `saved (ends in ${token.slice(-4)})` : 'cleared',
    })
  } catch {
    return NextResponse.json({ error: 'Could not save the token.' }, { status: 400 })
  }
}
