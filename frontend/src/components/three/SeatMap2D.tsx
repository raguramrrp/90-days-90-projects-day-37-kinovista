import type { ShowSeat } from '../../types';

interface SeatMap2DProps {
  seats: ShowSeat[];
  selectedSeatIds: number[];
  recommendedSeatIds?: number[];
  onSeatClick: (seat: ShowSeat) => void;
}

export function SeatMap2D({
  seats,
  selectedSeatIds,
  recommendedSeatIds = [],
  onSeatClick,
}: SeatMap2DProps) {
  const selectedSet = new Set(selectedSeatIds);
  const recSet = new Set(recommendedSeatIds);

  const rowsMap = new Map<string, ShowSeat[]>();
  for (const s of seats) {
    const arr = rowsMap.get(s.row_label) || [];
    arr.push(s);
    rowsMap.set(s.row_label, arr);
  }
  const orderedRows = Array.from(rowsMap.entries()).sort((a, b) => a[1][0].z - b[1][0].z);

  return (
    <div className="flex h-full flex-col overflow-auto rounded-xl border border-[#E6E6E6] bg-white p-4">
      <div className="mx-auto mb-5 w-3/4 max-w-xl rounded-full border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 text-center text-[11px] font-semibold tracking-[0.25em] text-[#626775]">
        PROJECTION SCREEN (2.39:1)
      </div>

      <div className="mx-auto flex flex-col gap-1.5">
        {orderedRows.map(([rowLabel, rowSeats]) => {
          const sorted = [...rowSeats].sort((a, b) => a.seat_number - b.seat_number);
          return (
            <div key={rowLabel} className="flex items-center gap-1.5">
              <span className="w-6 text-right text-[11px] font-semibold text-[#626775]">{rowLabel}</span>
              <div className="flex items-center gap-1">
                {sorted.map((seat, idx) => {
                  const prev = idx > 0 ? sorted[idx - 1] : null;
                  const aisleGap = prev && prev.block_name !== seat.block_name;
                  const isSel = selectedSet.has(seat.seat_id);
                  const isRec = recSet.has(seat.seat_id);

                  let cls = 'bg-white border-[#E52D32]/60 text-[#171A24] hover:bg-[#E52D32] hover:text-white';
                  let marker = '';
                  if (isSel) {
                    cls = 'bg-emerald-600 border-emerald-700 text-white font-bold';
                    marker = '✓';
                  } else if (seat.status === 'BOOKED') {
                    cls = 'bg-zinc-200 border-zinc-300 text-zinc-400 cursor-not-allowed';
                    marker = '×';
                  } else if (seat.status === 'ADMIN_BLOCKED') {
                    cls = 'bg-purple-100 border-purple-300 text-purple-600 cursor-not-allowed';
                    marker = '—';
                  } else if (seat.status === 'LOCKED') {
                    cls = seat.locked_by_me
                      ? 'bg-sky-600 border-sky-700 text-white'
                      : 'bg-amber-100 border-amber-400 text-amber-900 cursor-not-allowed';
                    marker = '⏳';
                  } else if (isRec) {
                    cls = 'bg-emerald-50 border-emerald-500 text-emerald-800 ring-1 ring-emerald-500';
                  }

                  return (
                    <button
                      key={seat.seat_id}
                      type="button"
                      onClick={() => onSeatClick(seat)}
                      title={`${seat.seat_code} · ${seat.category} · ₹${seat.dynamic_price} · ${seat.status}`}
                      aria-label={`Seat ${seat.seat_code}, ${seat.category}, ${seat.status}, INR ${seat.dynamic_price}`}
                      style={{ marginLeft: aisleGap ? '16px' : undefined }}
                      className={`flex h-6 w-6 items-center justify-center rounded border text-[10px] font-medium transition ${cls}`}
                    >
                      {marker || seat.seat_number}
                    </button>
                  );
                })}
              </div>
              <span className="w-6 text-left text-[11px] font-semibold text-[#626775]">{rowLabel}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
