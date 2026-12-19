import { useState, type FormEvent } from "react";
import type { PriceFilters as PriceFiltersType } from "../types";
import { parseFilters } from "../lib/reporting";

type Props = {
  value: PriceFiltersType;
  onApply: (filters: PriceFiltersType) => void;
};

export default function PriceFilters({ value, onApply }: Props) {
  const [minPrice, setMinPrice] = useState(value.minPrice?.toString() ?? "");
  const [maxPrice, setMaxPrice] = useState(value.maxPrice?.toString() ?? "");
  const [timeStart, setTimeStart] = useState(value.timeStart ?? "");
  const [timeEnd, setTimeEnd] = useState(value.timeEnd ?? "");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      onApply(parseFilters(minPrice, maxPrice, timeStart, timeEnd));
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The filters could not be applied.");
    }
  }

  function clear() {
    setMinPrice("");
    setMaxPrice("");
    setTimeStart("");
    setTimeEnd("");
    setError(null);
    onApply({ minPrice: null, maxPrice: null, timeStart: null, timeEnd: null });
  }

  return (
    <form className="filter-form" onSubmit={submit}>
      <div className="section-heading">
        <div>
          <p className="eyebrow">DISCOVER</p>
          <h2>Find your rate</h2>
        </div>
        <span className="filter-icon" aria-hidden="true">⌕</span>
      </div>

      <fieldset>
        <legend>Price per kWh</legend>
        <div className="range-fields">
          <label>
            <span>Minimum</span>
            <div className="input-with-prefix">
              <span aria-hidden="true">$</span>
              <input
                aria-label="Minimum price per kilowatt-hour"
                inputMode="decimal"
                min="0.0001"
                max="100"
                step="0.0001"
                type="number"
                value={minPrice}
                onChange={(event) => setMinPrice(event.target.value)}
                placeholder="Any"
              />
            </div>
          </label>
          <label>
            <span>Maximum</span>
            <div className="input-with-prefix">
              <span aria-hidden="true">$</span>
              <input
                aria-label="Maximum price per kilowatt-hour"
                inputMode="decimal"
                min="0.0001"
                max="100"
                step="0.0001"
                type="number"
                value={maxPrice}
                onChange={(event) => setMaxPrice(event.target.value)}
                placeholder="Any"
              />
            </div>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Observed during local time</legend>
        <div className="range-fields">
          <label>
            <span>From</span>
            <input
              aria-label="Start of local observation time range"
              type="time"
              value={timeStart}
              onChange={(event) => setTimeStart(event.target.value)}
            />
          </label>
          <label>
            <span>To</span>
            <input
              aria-label="End of local observation time range"
              type="time"
              value={timeEnd}
              onChange={(event) => setTimeEnd(event.target.value)}
            />
          </label>
        </div>
        <p className="field-hint">Times use each station’s local time. Overnight ranges are supported.</p>
      </fieldset>

      {error && <p className="inline-error" role="alert">{error}</p>}

      <div className="filter-actions">
        <button className="button button-primary" type="submit">Apply filters</button>
        <button className="button button-quiet" type="button" onClick={clear}>Clear</button>
      </div>
    </form>
  );
}
