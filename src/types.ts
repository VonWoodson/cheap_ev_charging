export type Station = {
  nrel_station_id: string;
  name: string;
  street_address: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  operator: string | null;
  network: string | null;
  connector_types: string[];
  level1_evse_count: number | null;
  level2_evse_count: number | null;
  dc_fast_evse_count: number | null;
  access_code: string | null;
  latitude: number;
  longitude: number;
  time_zone: string;
  nrel_pricing_text: string | null;
  price_per_kwh: number | null;
  observed_at: string | null;
  submitted_at: string | null;
  total_count: number;
};

export type PriceReport = {
  id: number;
  station_id: string;
  price_per_kwh: number;
  observed_at: string;
  submitted_at: string;
};

export type Viewport = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export type PriceFilters = {
  minPrice: number | null;
  maxPrice: number | null;
  timeStart: string | null;
  timeEnd: string | null;
};

export type Database = {
  public: {
    Tables: {
      stations: {
        Row: Omit<Station, "price_per_kwh" | "observed_at" | "submitted_at" | "total_count">;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      price_reports: {
        Row: PriceReport;
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_stations_in_viewport: {
        Args: {
          p_west: number;
          p_south: number;
          p_east: number;
          p_north: number;
          p_min_price?: number | null;
          p_max_price?: number | null;
          p_time_start?: string | null;
          p_time_end?: string | null;
        };
        Returns: Station[];
      };
      submit_price_report: {
        Args: {
          p_station_id: string;
          p_price_per_kwh: number;
          p_observed_at: string;
        };
        Returns: PriceReport[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
