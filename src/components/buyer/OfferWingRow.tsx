import { compareOccupancyWings, wingStatuses } from '@/domain/occupancyWing';
import type { Flat } from '@/domain/shortlistOffer';

const revisionLabels = {
  'not-entered': 'Offered wing unclear',
  unresolved: 'Offered wing unclear',
  match: 'Same offered wing reported',
  mismatch: 'Offered wing changed',
} as const;

function WingDetails({ flat }: { flat: Flat }) {
  return <>
    <p>Offered: {flat.offeredWing?.trim() || 'Not entered'}</p>
    {flat.phase.stage === 'ready' && <>
      <p>Certificate: {flat.phase.documentWing?.trim() || 'Not entered'}</p>
      <p className="font-medium text-amber-200">{wingStatuses[compareOccupancyWings(flat.offeredWing, flat.phase.documentWing)]}</p>
    </>}
  </>;
}

export function OfferWingRow({ saved, current }: { saved: Flat; current: Flat }) {
  if (![saved.offeredWing, saved.phase.documentWing, current.offeredWing, current.phase.documentWing].some(value => value?.trim())) return null;
  return <tr className="border-b border-slate-700 print:break-inside-avoid">
    <th scope="row" className="py-2 pr-1.5 align-top [overflow-wrap:anywhere]">Occupancy wing identifiers</th>
    <td className="px-1.5 py-2 align-top [overflow-wrap:anywhere]"><WingDetails flat={saved} /></td>
    <td className="px-1.5 py-2 align-top [overflow-wrap:anywhere]">
      <p className="font-medium text-amber-200">{revisionLabels[compareOccupancyWings(saved.offeredWing, current.offeredWing)]}</p>
      <WingDetails flat={current} />
    </td>
  </tr>;
}
