-- Run this migration after enabling PostGIS, Neon Managed Auth (anonymous access),
-- and the Neon Data API for the project.

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

CREATE TABLE IF NOT EXISTS public.stations (
    nrel_station_id text PRIMARY KEY,
    name text NOT NULL,
    street_address text,
    city text,
    state text,
    postal_code text,
    operator text,
    network text,
    connector_types text[] NOT NULL DEFAULT '{}',
    level1_evse_count integer CHECK (level1_evse_count >= 0),
    level2_evse_count integer CHECK (level2_evse_count >= 0),
    dc_fast_evse_count integer CHECK (dc_fast_evse_count >= 0),
    access_code text,
    latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    location extensions.geography(Point, 4326) NOT NULL,
    time_zone text NOT NULL,
    nrel_pricing_text text,
    nrel_source_updated_at text,
    imported_at timestamptz NOT NULL DEFAULT now(),
    CHECK (extensions.ST_Y(location::extensions.geometry) = latitude),
    CHECK (extensions.ST_X(location::extensions.geometry) = longitude)
);

ALTER TABLE public.stations
    ADD COLUMN IF NOT EXISTS level1_evse_count integer CHECK (level1_evse_count >= 0),
    ADD COLUMN IF NOT EXISTS level2_evse_count integer CHECK (level2_evse_count >= 0),
    ADD COLUMN IF NOT EXISTS dc_fast_evse_count integer CHECK (dc_fast_evse_count >= 0);

CREATE INDEX IF NOT EXISTS stations_location_gix
    ON public.stations USING GIST (location);

CREATE TABLE IF NOT EXISTS public.price_reports (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    station_id text NOT NULL REFERENCES public.stations (nrel_station_id),
    price_per_kwh numeric(10, 4) NOT NULL
        CHECK (price_per_kwh > 0 AND price_per_kwh <= 100),
    observed_at timestamptz NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    reporter_id text NOT NULL DEFAULT auth.user_id()
);

CREATE INDEX IF NOT EXISTS price_reports_station_observed_idx
    ON public.price_reports (station_id, observed_at DESC, submitted_at DESC);
CREATE INDEX IF NOT EXISTS price_reports_reporter_submitted_idx
    ON public.price_reports (reporter_id, submitted_at DESC);

ALTER TABLE public.stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stations_public_read ON public.stations;
CREATE POLICY stations_public_read
    ON public.stations
    FOR SELECT
    TO anonymous
    USING (true);

DROP POLICY IF EXISTS reports_public_read ON public.price_reports;
CREATE POLICY reports_public_read
    ON public.price_reports
    FOR SELECT
    TO anonymous
    USING (true);

GRANT USAGE ON SCHEMA public TO anonymous;
GRANT SELECT (
    nrel_station_id,
    name,
    street_address,
    city,
    state,
    postal_code,
    operator,
    network,
    connector_types,
    level1_evse_count,
    level2_evse_count,
    dc_fast_evse_count,
    access_code,
    latitude,
    longitude,
    time_zone,
    nrel_pricing_text,
    nrel_source_updated_at
) ON public.stations TO anonymous;
GRANT SELECT (
    id,
    station_id,
    price_per_kwh,
    observed_at,
    submitted_at
) ON public.price_reports TO anonymous;
REVOKE INSERT, UPDATE, DELETE ON public.stations FROM anonymous;
REVOKE INSERT, UPDATE, DELETE ON public.price_reports FROM anonymous;

CREATE OR REPLACE FUNCTION public.parse_nrel_price_per_kwh(p_pricing_text text)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $function$
    SELECT CASE
        WHEN lower(btrim(p_pricing_text)) = 'free' THEN 0::numeric
        ELSE substring(
            btrim(p_pricing_text)
            FROM '(?i)^\$?([0-9]+(?:\.[0-9]+)?)\s*(?:per\s+kwh|/kwh)(?:\s+energy\s+fee)?$'
        )::numeric
    END
$function$;

REVOKE ALL ON FUNCTION public.parse_nrel_price_per_kwh(text) FROM PUBLIC;

DROP FUNCTION IF EXISTS public.get_stations_in_viewport(
    double precision, double precision, double precision, double precision,
    numeric, numeric, time without time zone, time without time zone
);

CREATE OR REPLACE FUNCTION public.get_stations_in_viewport(
    p_west double precision,
    p_south double precision,
    p_east double precision,
    p_north double precision,
    p_min_price numeric DEFAULT NULL,
    p_max_price numeric DEFAULT NULL,
    p_time_start time without time zone DEFAULT NULL,
    p_time_end time without time zone DEFAULT NULL
)
RETURNS TABLE (
    nrel_station_id text,
    name text,
    street_address text,
    city text,
    state text,
    postal_code text,
    operator text,
    network text,
    connector_types text[],
    level1_evse_count integer,
    level2_evse_count integer,
    dc_fast_evse_count integer,
    access_code text,
    latitude double precision,
    longitude double precision,
    time_zone text,
    nrel_pricing_text text,
    price_per_kwh numeric,
    observed_at timestamptz,
    submitted_at timestamptz,
    total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, auth, pg_temp
AS $function$
BEGIN
    IF p_west NOT BETWEEN -180 AND 180
       OR p_east NOT BETWEEN -180 AND 180
       OR p_south NOT BETWEEN -90 AND 90
       OR p_north NOT BETWEEN -90 AND 90
       OR p_south > p_north THEN
        RAISE EXCEPTION 'Invalid map bounds';
    END IF;

    IF (p_time_start IS NULL) <> (p_time_end IS NULL)
       OR p_time_start = p_time_end THEN
        RAISE EXCEPTION 'Provide a distinct start and end time, or leave both empty';
    END IF;

    IF p_min_price < 0 OR p_max_price < 0
       OR (p_min_price IS NOT NULL AND p_max_price IS NOT NULL AND p_min_price > p_max_price) THEN
        RAISE EXCEPTION 'Invalid price range';
    END IF;

    RETURN QUERY
    WITH matching AS (
        SELECT
            s.nrel_station_id,
            s.name,
            s.street_address,
            s.city,
            s.state,
            s.postal_code,
            s.operator,
            s.network,
            s.connector_types,
            s.level1_evse_count,
            s.level2_evse_count,
            s.dc_fast_evse_count,
            s.access_code,
            s.latitude,
            s.longitude,
            s.time_zone,
            s.nrel_pricing_text,
            COALESCE(
                report.price_per_kwh,
                public.parse_nrel_price_per_kwh(s.nrel_pricing_text)
            ) AS price_per_kwh,
            report.observed_at,
            report.submitted_at
        FROM public.stations AS s
        LEFT JOIN LATERAL (
            SELECT
                pr.price_per_kwh,
                pr.observed_at,
                pr.submitted_at
            FROM public.price_reports AS pr
            WHERE pr.station_id = s.nrel_station_id
              AND (
                    p_time_start IS NULL
                    OR CASE
                        WHEN p_time_start < p_time_end THEN
                            (pr.observed_at AT TIME ZONE s.time_zone)::time >= p_time_start
                            AND (pr.observed_at AT TIME ZONE s.time_zone)::time < p_time_end
                        ELSE
                            (pr.observed_at AT TIME ZONE s.time_zone)::time >= p_time_start
                            OR (pr.observed_at AT TIME ZONE s.time_zone)::time < p_time_end
                    END
              )
            ORDER BY pr.observed_at DESC, pr.submitted_at DESC
            LIMIT 1
        ) AS report ON true
        WHERE (
            (p_west <= p_east AND extensions.ST_Intersects(
                s.location,
                extensions.ST_MakeEnvelope(p_west, p_south, p_east, p_north, 4326)::extensions.geography
            ))
            OR
            (p_west > p_east AND (
                extensions.ST_Intersects(
                    s.location,
                    extensions.ST_MakeEnvelope(p_west, p_south, 180, p_north, 4326)::extensions.geography
                )
                OR extensions.ST_Intersects(
                    s.location,
                    extensions.ST_MakeEnvelope(-180, p_south, p_east, p_north, 4326)::extensions.geography
                )
            ))
        )
    ),
    filtered AS (
        SELECT
            m.*,
            count(*) OVER () AS match_count
        FROM matching AS m
        WHERE
            (p_time_start IS NULL OR m.observed_at IS NOT NULL)
            AND (p_min_price IS NULL OR m.price_per_kwh >= p_min_price)
            AND (p_max_price IS NULL OR m.price_per_kwh <= p_max_price)
    )
    SELECT
        f.nrel_station_id,
        f.name,
        f.street_address,
        f.city,
        f.state,
        f.postal_code,
        f.operator,
        f.network,
        f.connector_types,
        f.level1_evse_count,
        f.level2_evse_count,
        f.dc_fast_evse_count,
        f.access_code,
        f.latitude,
        f.longitude,
        f.time_zone,
        f.nrel_pricing_text,
        f.price_per_kwh,
        f.observed_at,
        f.submitted_at,
        f.match_count
    FROM filtered AS f
    ORDER BY f.price_per_kwh NULLS LAST, f.name
    LIMIT 2500;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_price_report(
    p_station_id text,
    p_price_per_kwh numeric,
    p_observed_at timestamptz
)
RETURNS TABLE (
    id bigint,
    station_id text,
    price_per_kwh numeric,
    observed_at timestamptz,
    submitted_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, pg_temp
AS $function$
DECLARE
    v_reporter_id text;
    v_recent_report_count integer;
BEGIN
    v_reporter_id := auth.user_id();

    IF v_reporter_id IS NULL THEN
        RAISE EXCEPTION 'Anonymous session required';
    END IF;

    IF p_price_per_kwh IS NULL OR p_price_per_kwh <= 0 OR p_price_per_kwh > 100 THEN
        RAISE EXCEPTION 'Price must be greater than zero and at most $100 per kWh';
    END IF;

    IF p_observed_at IS NULL OR p_observed_at > now() + interval '5 minutes' THEN
        RAISE EXCEPTION 'Observation time cannot be in the future';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.stations
        WHERE nrel_station_id = p_station_id
    ) THEN
        RAISE EXCEPTION 'Station not found';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(v_reporter_id, 0));

    SELECT count(*)::integer
    INTO v_recent_report_count
    FROM public.price_reports
    WHERE reporter_id = v_reporter_id
      AND submitted_at > now() - interval '1 hour';

    IF v_recent_report_count >= 5 THEN
        RAISE EXCEPTION 'Report limit reached; try again later';
    END IF;

    RETURN QUERY
    INSERT INTO public.price_reports (
        station_id,
        price_per_kwh,
        observed_at,
        reporter_id
    )
    VALUES (
        p_station_id,
        p_price_per_kwh,
        p_observed_at,
        v_reporter_id
    )
    RETURNING
        public.price_reports.id,
        public.price_reports.station_id,
        public.price_reports.price_per_kwh,
        public.price_reports.observed_at,
        public.price_reports.submitted_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_stations_in_viewport(
    double precision, double precision, double precision, double precision,
    numeric, numeric, time without time zone, time without time zone
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_stations_in_viewport(
    double precision, double precision, double precision, double precision,
    numeric, numeric, time without time zone, time without time zone
) TO anonymous;

REVOKE ALL ON FUNCTION public.submit_price_report(text, numeric, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_price_report(text, numeric, timestamptz) TO anonymous;

REVOKE ALL ON SEQUENCE public.price_reports_id_seq FROM PUBLIC, anonymous;
