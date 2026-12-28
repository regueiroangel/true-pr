import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { CARD_H, CARD_W, drawCard, type Card } from '../lib/card';
import { byAge, discParts } from '../lib/disc';
import { day, num, toUnit } from '../lib/format';
import { sessionSeries, type ExerciseSummary } from '../lib/records';

const SITE = 'truepr.regueiroangel.tech';

/** A button that turns one exercise into a picture to share or save. */
export function ShareButton({ s, className = 'btn' }: { s: ExerciseSummary; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        Share
      </button>
      {open && <ShareDialog s={s} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ s, onClose }: { s: ExerciseSummary; onClose: () => void }) {
  const { rows, gym, config } = useApp();
  const [names, setNames] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const card = useMemo<Card>(() => {
    const gyms = byAge(s.byGym);
    const parts = discParts(gyms, sessionSeries(rows, s.templateId), gym);
    const max = s.overall.bestWeight?.value ?? 1;
    const sessions = gyms.reduce((n, g) => n + g.sessionCount, 0);
    const first = gyms.reduce((m, g) => ((g.firstDate ?? m) < m ? g.firstDate! : m), s.lastDate);
    return {
      title: s.title,
      line: `Best weight ${gyms.length > 1 ? 'at each gym' : ''}`.trim() + `. ${sessions} ${sessions === 1 ? 'session' : 'sessions'} since ${day(first)}.`,
      unit: config.unit,
      parts,
      gyms: gyms.map((g, i) => ({
        name: names ? gym(g.gymKey).name : `Gym ${i + 1}`,
        color: gym(g.gymKey).color,
        value: num(toUnit(g.raw.bestWeight?.value ?? 0, config.unit)),
        fraction: (g.raw.bestWeight?.value ?? 0) / max,
      })),
      site: SITE,
    };
  }, [s, rows, gym, config.unit, names]);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let live = true;
    setFile(null);
    // The canvas cannot wait for a font by itself.
    void Promise.all([document.fonts.load("850 90px 'Archivo Variable'"), document.fonts.load("450 34px 'Archivo Variable'")])
      .catch(() => undefined)
      .then(() => {
        const ctx = canvas.current?.getContext('2d');
        if (!live || !ctx) return;
        drawCard(ctx, card);
        canvas.current!.toBlob((b) => {
          if (!live) return;
          if (b) setFile(new File([b], `true-pr-${s.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}.png`, { type: 'image/png' }));
          else setFailed(true);
        }, 'image/png');
      });
    return () => {
      live = false;
    };
  }, [card, s.title]);

  const canShare = file != null && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

  function save() {
    if (!file) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }
  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // Closing the share sheet is not an error.
      if ((e as Error).name !== 'AbortError') save();
    }
  }

  return (
    <dialog ref={dialog} className="share" aria-label={`Share ${s.title}`} onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
      <div className="share-body">
        <canvas ref={canvas} width={CARD_W} height={CARD_H} role="img" aria-label={`${s.title}: ${card.gyms.map((g) => `${g.value} ${card.unit} at ${g.name}`).join(', ')}`} />
        <div className="share-side">
          <h2>Share this record</h2>
          <p>The picture is made in this browser. Nothing is uploaded until you send it.</p>
          <label className="check">
            <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} /> Show gym names
          </label>
          {failed && <p role="alert">This browser could not make the picture. Take a screenshot instead.</p>}
          <div className="row">
            {canShare && (
              <button className="btn btn-primary" onClick={share}>
                Share picture
              </button>
            )}
            <button className={`btn${canShare ? '' : ' btn-primary'}`} disabled={!file} onClick={save}>
              Save picture
            </button>
            <button className="btn" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
