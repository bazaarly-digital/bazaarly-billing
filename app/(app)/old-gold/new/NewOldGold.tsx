'use client'
import { useRouter } from 'next/navigation'
import OldGoldForm from '@/components/OldGoldForm'
export default function NewOldGold({ purities, deduction, phone, canRaise }: { purities: any[]; deduction: number; phone: string; canRaise: boolean }) {
  const router = useRouter()
  return <OldGoldForm purities={purities} defaultDeduction={deduction} phone={phone} canRaise={canRaise} onDone={(v) => router.push(`/old-gold/${v.id}?new=1`)} />
}
