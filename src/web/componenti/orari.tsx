// Le ore in cui guardare su Vinted: quante se ne vuole.

export function Orari({ scelti, cambia }: { scelti: number[]; cambia: (ore: number[]) => void }) {
  return (
    <div className="orari" role="group" aria-label="Ore in cui guardare">
      {Array.from({ length: 24 }, (_, h) => (h + 6) % 24).map((h) => {
        const si = scelti.includes(h);
        return <button key={h} type="button" aria-pressed={si} disabled={si && scelti.length === 1} onClick={() => cambia(si ? scelti.filter((x) => x !== h) : [...scelti, h].sort((a, b) => a - b))}>{h}:00</button>;
      })}
    </div>
  );
}
