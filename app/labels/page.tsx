import bwip from 'bwip-js/node'
import { requireStaff } from '@/lib/staff'
import { supabaseServer } from '@/lib/supabase-server'
import { g3 } from '@/lib/stock'
import PrintButton from './PrintButton'

export const dynamic = 'force-dynamic'

// Jewellery tail tags, 95 × 15 mm (TSC printer). The first ~60 mm is printed;
// the rest is the tail that loops round the piece.
export default async function Labels({ searchParams }: { searchParams: { ids?: string } }) {
  await requireStaff(['owner', 'manager'])
  const ids = (searchParams.ids ?? '').split(',').filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 300)
  const sb = supabaseServer()
  const { data: pieces } = ids.length ? await sb.from('eb_pieces').select('id,tag,item_id,gross_g,net_g,huid,mrp,stone_value').in('id', ids).eq('status', 'in_stock') : { data: [] }
  const itemIds = Array.from(new Set((pieces ?? []).map((p) => p.item_id)))
  const [{ data: items }, { data: purities }] = await Promise.all([
    itemIds.length ? sb.from('eb_items').select('id,name,purity_id,pricing').in('id', itemIds) : Promise.resolve({ data: [] as any[] }),
    sb.from('eb_purities').select('id,code')])
  const shop = process.env.NEXT_PUBLIC_SHOP_NAME?.split('·')[0].trim() ?? ''
  const list = (pieces ?? []).sort((a, b) => a.tag.localeCompare(b.tag))

  return (
    <html><body style={{ margin: 0, background: '#e9e4dc' }}>
      <style>{`
        @page { size: 95mm 15mm; margin: 0 }
        .lab { width: 95mm; height: 15mm; background: #fff; display: flex; font-family: Arial, sans-serif; color: #000; overflow: hidden; box-sizing: border-box; padding: 1mm 0 1mm 2mm }
        .bc { width: 29mm; display: flex; flex-direction: column; justify-content: center }
        .bc svg { width: 28mm; height: 8.5mm; display: block }
        .bc div { font-size: 7.5pt; font-weight: 700; letter-spacing: .3px; margin-top: .4mm }
        .info { width: 29mm; padding-left: 1.5mm; font-size: 6.5pt; line-height: 1.25; display: flex; flex-direction: column; justify-content: center; border-left: .2mm dashed #999 }
        .info b { font-size: 7pt }
        .tail { flex: 1 }
        .screen { padding: 20px; font: 14px Arial } .screen .lab { margin: 0 0 6px; box-shadow: 0 0 0 1px #ccc }
        .bar { display: flex; gap: 12px; align-items: center; margin-bottom: 16px }
        @media print { body { background: #fff } .bar { display: none } .screen { padding: 0 } .screen .lab { margin: 0; box-shadow: none; break-after: page } .screen .lab:last-of-type { break-after: auto } }
      `}</style>
      <div className="screen">
        <div className="bar"><b>{list.length} tag{list.length === 1 ? '' : 's'}</b><span>Label size 95 × 15 mm. In the print window choose the TSC printer, scale 100%, no margins.</span><PrintButton /></div>
        {list.map((p) => {
          const it = (items ?? []).find((i: any) => i.id === p.item_id)
          const pu = (purities ?? []).find((x) => x.id === it?.purity_id)
          const svg = bwip.toSVG({ bcid: 'code128', text: p.tag, height: 8, includetext: false, paddingwidth: 0, paddingheight: 0 })
          return (
            <div className="lab" key={p.id}>
              <div className="bc"><span dangerouslySetInnerHTML={{ __html: svg }} /><div>{p.tag}</div></div>
              <div className="info">
                <b>{it?.name}</b>
                {it?.pricing === 'mrp' ? <span>MRP ₹{Number(p.mrp).toLocaleString('en-IN')}</span>
                  : <><span>{pu?.code} · G {g3(p.gross_g)} · N {g3(p.net_g)}</span>{p.huid && <span>HUID {p.huid}</span>}{Number(p.stone_value) > 0 && <span>Stone ₹{Number(p.stone_value).toLocaleString('en-IN')}</span>}</>}
                <span style={{ color: '#444' }}>{shop}</span>
              </div>
              <div className="tail" />
            </div>)
        })}
        {list.length === 0 && <p>No pieces in stock were picked.</p>}
      </div>
    </body></html>
  )
}
