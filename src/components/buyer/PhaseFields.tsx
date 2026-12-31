import { compareOccupancyWings, wingStatuses } from '@/domain/occupancyWing';
import { blankPhaseEvidence, phaseMatches, stages, type PhaseEvidence } from '@/domain/shortlist';
import { ShortlistField, ShortlistSelect } from './ShortlistField';

function CertificateWing({ offered, named, update }: { offered?: string; named?: string; update: (wing: string) => void }) {
  return <>
    <ShortlistField label="Wing named on occupancy certificate" value={named ?? ''} maxLength={80} update={update} />
    <p className="mt-1 text-xs text-slate-400 print:hidden">Use one label such as Wing A or Tower 2. Lists, ranges and unclear labels need a manual check.</p>
    <p role="status" className="mt-2 text-xs text-amber-200">{wingStatuses[compareOccupancyWings(offered, named)]}. Based on the identifiers you entered.</p>
  </>;
}

export function PhaseFields({ value, offeredWing, update, updateOfferedWing }: {
  value: PhaseEvidence;
  offeredWing?: string;
  update: (value: PhaseEvidence) => void;
  updateOfferedWing: (wing: string) => void;
}) {
  return <fieldset className="mt-5 print:mt-3">
    <legend className="font-semibold">Progress or occupancy evidence</legend>
    <ShortlistField label="Offered building or wing" value={offeredWing ?? ''} maxLength={80} update={updateOfferedWing} />
    <ShortlistSelect label="Offered flat stage" value={value.stage} options={stages} update={(stage) => update({ ...blankPhaseEvidence, stage })} />
    <p className="mt-2 text-xs leading-5 text-slate-400">For an under-construction flat, look for the latest progress filing. For a flat advertised as ready to move, ask for the occupancy certificate that covers the offered building or phase.</p>
    {value.stage === 'ready' && <CertificateWing offered={offeredWing} named={value.documentWing} update={(documentWing) => update({ ...value, documentWing })} />}
    <ShortlistSelect label="Document coverage" value={value.match} options={phaseMatches} update={(match) => update({ ...value, match })} />
    <ShortlistField label="Phase document reference" value={value.reference} maxLength={500} update={(reference) => update({ ...value, reference })} />
    <ShortlistField label="Phase document date checked" type="date" value={value.checked} update={(checked) => update({ ...value, checked })} />
  </fieldset>;
}
