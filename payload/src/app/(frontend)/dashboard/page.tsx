'use client'

import { useEffect, useState } from 'react'
import { payloadFetch } from '@/lib/payload'

export default function DashboardPage() {
  const [user, setUser] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      try {
        const data = await payloadFetch('/api/users/me') as { user: any }
        setUser(data.user)
      } catch {
        setError('Unauthorized')
      }
    }

    load()
  }, [])

  if (error) return <p>{error}</p>
  if (!user) return <p>Loading…</p>

  return (
    <div>
      <h1>Dashboard</h1>
      <p>Email: {user.email}</p>
      <p>Role: {user.role}</p>
    </div>
  )
}
