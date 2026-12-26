import { Vehicle, Make, Model, SiteSettings, FuelType, TransmissionType, BodyType } from "@/types";
import { INITIAL_VEHICLES, INITIAL_MAKES, INITIAL_MODELS, INITIAL_SITE_SETTINGS } from "./mockData";
import { supabase } from "@/lib/supabase/client";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAppropriateCarPhoto } from "@/lib/utils";

// Global singleton store for vehicles across API routes and page requests
const globalStore = globalThis as unknown as { __vehiclesCache?: Vehicle[] };

// Global & persistent vehicles store
if (!globalStore.__vehiclesCache) {
  globalStore.__vehiclesCache = [...INITIAL_VEHICLES];
}

function getVehiclesCache(): Vehicle[] {
  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem("nscb_custom_vehicles");
      if (stored) {
        const parsed: Vehicle[] = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const customIds = new Set(parsed.map((p) => p.id));
          const baseRemaining = INITIAL_VEHICLES.filter((v) => !customIds.has(v.id));
          globalStore.__vehiclesCache = [...parsed, ...baseRemaining];
          return globalStore.__vehiclesCache;
        }
      }
    } catch {
      // Ignore JSON error
    }
  }
  if (!globalStore.__vehiclesCache || globalStore.__vehiclesCache.length === 0) {
    globalStore.__vehiclesCache = [...INITIAL_VEHICLES];
  }
  return globalStore.__vehiclesCache;
}

function setVehiclesCache(items: Vehicle[]) {
  globalStore.__vehiclesCache = items;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("nscb_custom_vehicles", JSON.stringify(items));
      window.dispatchEvent(new Event("nscb-vehicles-updated"));
    } catch {
      // Ignore localStorage error
    }
  }
}

// In-memory runtime cache for development & fallback when Supabase keys are pending
let makesCache: Make[] = [...INITIAL_MAKES];
const modelsCache: Model[] = [...INITIAL_MODELS];
let siteSettingsCache: SiteSettings = { ...INITIAL_SITE_SETTINGS };

export interface InventoryFilterParams {
  search?: string;
  make?: string;
  model?: string;
  fuel?: string;
  transmission?: string;
  bodyType?: string;
  minPrice?: number;
  maxPrice?: number;
  minYear?: number;
  maxYear?: number;
  maxMileage?: number;
  status?: string;
  sortBy?: 'newest' | 'price_asc' | 'price_desc' | 'mileage_asc';
}

export const DataStore = {
  // --- VEHICLES ---
  getVehicles(filters?: InventoryFilterParams): Vehicle[] {
    let result = [...getVehiclesCache()];

    if (filters) {
      if (filters.status) {
        result = result.filter(v => v.status === filters.status);
      } else {
        // default public view: AVAILABLE, RESERVED, SOLD
        result = result.filter(v => v.status !== 'DRAFT' && v.status !== 'ARCHIVED');
      }

      if (filters.search) {
        const tokens = filters.search.toLowerCase().trim().split(/\s+/).filter(Boolean);
        result = result.filter(v => {
          const haystack = [
            v.variant,
            v.make?.name,
            v.model?.name,
            v.color,
            v.year?.toString(),
            v.fuel_type,
            v.transmission,
            v.body_type,
            v.registration_number,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return tokens.every((tok) => haystack.includes(tok));
        });
      }

      if (filters.make && filters.make !== 'all') {
        result = result.filter(v => v.make?.slug.toLowerCase() === filters.make?.toLowerCase() || v.make_id === filters.make);
      }

      if (filters.model && filters.model !== 'all') {
        result = result.filter(v => v.model?.slug.toLowerCase() === filters.model?.toLowerCase() || v.model_id === filters.model);
      }

      if (filters.fuel && filters.fuel !== 'all') {
        result = result.filter(v => v.fuel_type.toLowerCase() === filters.fuel?.toLowerCase());
      }

      if (filters.transmission && filters.transmission !== 'all') {
        result = result.filter(v => v.transmission.toLowerCase() === filters.transmission?.toLowerCase());
      }

      if (filters.bodyType && filters.bodyType !== 'all') {
        result = result.filter(v => v.body_type.toLowerCase() === filters.bodyType?.toLowerCase());
      }

      if (filters.minPrice !== undefined && filters.minPrice > 0) {
        result = result.filter(v => v.price >= filters.minPrice!);
      }

      if (filters.maxPrice !== undefined && filters.maxPrice > 0) {
        result = result.filter(v => v.price <= filters.maxPrice!);
      }

      if (filters.minYear !== undefined && filters.minYear > 0) {
        result = result.filter(v => v.year >= filters.minYear!);
      }

      if (filters.maxYear !== undefined && filters.maxYear > 0) {
        result = result.filter(v => v.year <= filters.maxYear!);
      }

      if (filters.maxMileage !== undefined && filters.maxMileage > 0) {
        result = result.filter(v => v.mileage <= filters.maxMileage!);
      }

      if (filters.sortBy) {
        switch (filters.sortBy) {
          case 'newest':
            result.sort((a, b) => b.year - a.year);
            break;
          case 'price_asc':
            result.sort((a, b) => a.price - b.price);
            break;
          case 'price_desc':
            result.sort((a, b) => b.price - a.price);
            break;
          case 'mileage_asc':
            result.sort((a, b) => a.mileage - b.mileage);
            break;
        }
      }
    }

    return result;
  },
  
  async fetchVehiclesLive(): Promise<Vehicle[]> {
    const client = supabaseAdmin || supabase;
    if (client) {
      try {
        const { data, error } = await client
          .from('vehicles')
          .select(`
            *,
            make:makes(*),
            model:models(*),
            images:vehicle_images(*)
          `)
          .in('status', ['AVAILABLE', 'RESERVED', 'SOLD']);

        if (!error && data && data.length > 0) {
          const list = getVehiclesCache();
          const localMap = new Map(list.map(v => [v.id, v]));
          const remoteSlugs = new Set((data as Vehicle[]).map(r => r.slug));
          const merged = (data as Vehicle[]).map(remoteV => {
            const sortedRemote: Vehicle = {
              ...remoteV,
              images: Array.isArray(remoteV.images)
                ? [...remoteV.images].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
                : [],
            };
            const localV = localMap.get(sortedRemote.id);
            if (localV) {
              const localTime = localV.updated_at ? new Date(localV.updated_at).getTime() : 0;
              const remoteTime = sortedRemote.updated_at ? new Date(sortedRemote.updated_at).getTime() : 0;
              if (!sortedRemote.updated_at || localTime > remoteTime) {
                return localV;
              }
            }
            return sortedRemote;
          });
          const remoteIds = new Set(data.map((d: any) => d.id));
          // Drop stale local entries that already exist in Supabase under the same slug
          const localOnly = list.filter(v => !remoteIds.has(v.id) && !remoteSlugs.has(v.slug));
          const finalResult = [...merged, ...localOnly];
          setVehiclesCache(finalResult);
          return finalResult;
        }
      } catch (e) {
        console.error('Supabase fetchVehicles error:', e);
      }
    }
    return [...getVehiclesCache()];
  },

  async fetchMakesLive(): Promise<Make[]> {
    const client = supabaseAdmin || supabase;
    if (client) {
      try {
        const { data, error } = await client
          .from('makes')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true });

        if (!error && data && data.length > 0) {
          const remoteMakes = data as Make[];
          const remoteSlugs = new Set(remoteMakes.map(m => m.slug.toLowerCase()));
          const missingLocal = INITIAL_MAKES.filter(m => !remoteSlugs.has(m.slug.toLowerCase()));
          makesCache = [...remoteMakes, ...missingLocal];
          return makesCache;
        }
      } catch (e) {
        console.error('Supabase fetchMakes error:', e);
      }
    }
    return [...makesCache];
  },

  getAllVehiclesAdmin(): Vehicle[] {
    return [...getVehiclesCache()];
  },

  getVehicleBySlug(slug: string): Vehicle | undefined {
    return getVehiclesCache().find(v => v.slug === slug);
  },

  getVehicleById(id: string): Vehicle | undefined {
    return getVehiclesCache().find(v => v.id === id || v.slug === id);
  },

  getFeaturedVehicles(): Vehicle[] {
    return getVehiclesCache().filter(v => v.is_featured && v.status === 'AVAILABLE');
  },

  getNewArrivals(): Vehicle[] {
    return getVehiclesCache().filter(v => v.is_new_arrival && v.status === 'AVAILABLE');
  },

  getHotDeals(): Vehicle[] {
    return getVehiclesCache().filter(v => v.is_hot_deal && v.status === 'AVAILABLE');
  },

  addVehicle(vehicle: Omit<Vehicle, 'id'> & { id?: string; make_name?: string; model_name?: string; image_url?: string }): Vehicle {
    const list = getVehiclesCache();
    const id = vehicle.id || `v-${Date.now()}`;
    const make = vehicle.make || makesCache.find(m => m.id === vehicle.make_id) || {
      id: vehicle.make_id || 'm-custom',
      name: (vehicle as any).make_name || 'Car',
      slug: ((vehicle as any).make_name || 'car').toLowerCase().replace(/\s+/g, '-'),
      is_active: true,
      sort_order: 99
    };
    const model = vehicle.model || modelsCache.find(m => m.id === vehicle.model_id) || {
      id: vehicle.model_id || 'mod-custom',
      make_id: make.id,
      name: (vehicle as any).model_name || vehicle.variant || 'Model',
      slug: ((vehicle as any).model_name || vehicle.variant || 'model').toLowerCase().replace(/\s+/g, '-'),
      is_active: true
    };
    
    // Ensure appropriate car photo is assigned
    let images = vehicle.images && vehicle.images.length > 0 ? [...vehicle.images] : [];
    if (images.length === 0 || !images[0]?.image_url || images[0].image_url.includes("photo-1549399542-7e3f8b79c341")) {
      const photo = getAppropriateCarPhoto(make.name, model.name, vehicle.body_type);
      images = [
        {
          id: `img-${Date.now()}`,
          vehicle_id: id,
          storage_path: photo,
          image_url: photo,
          alt_text: `${make.name} ${model.name}`,
          sort_order: 0,
          is_primary: true
        }
      ];
    }
    
    const newVehicle: Vehicle = {
      ...vehicle,
      id,
      make,
      model,
      images,
      created_at: vehicle.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Remove if already exists with same id or slug
    const filtered = list.filter(v => v.id !== id && v.slug !== newVehicle.slug);
    filtered.unshift(newVehicle);
    setVehiclesCache(filtered);
    return newVehicle;
  },

  updateVehicle(id: string, updates: Partial<Vehicle> & { imageUrl?: string; make_name?: string; model_name?: string }): Vehicle | undefined {
    const list = getVehiclesCache();
    const idx = list.findIndex(v => v.id === id || v.slug === id);
    if (idx === -1) {
      if (updates.slug || updates.stock_number || updates.variant || updates.price !== undefined) {
        return this.addVehicle({
          ...(updates as any),
          id,
          slug: updates.slug || id,
          stock_number: updates.stock_number || `NSCB-${Date.now().toString().slice(-4)}`,
        });
      }
      return undefined;
    }

    const make = updates.make
      || (updates.make_id ? makesCache.find(m => m.id === updates.make_id) : undefined)
      || list[idx].make;

    let model = updates.model;
    if (!model && updates.model_name) {
      model = {
        id: updates.model_id || list[idx].model?.id || `mod-${Date.now()}`,
        make_id: make?.id || list[idx].make_id,
        name: updates.model_name,
        slug: updates.model_name.toLowerCase().replace(/\s+/g, '-'),
        is_active: true
      };
    } else if (!model && updates.model_id) {
      model = modelsCache.find(m => m.id === updates.model_id) || list[idx].model;
    } else if (!model) {
      model = list[idx].model;
    }

    let images = updates.images || list[idx].images;
    const newImgUrl = updates.imageUrl || (updates as any).image_url;
    if (newImgUrl) {
      images = [
        {
          id: list[idx].images?.[0]?.id || `img-${Date.now()}`,
          vehicle_id: id,
          storage_path: newImgUrl,
          image_url: newImgUrl,
          alt_text: `${make?.name || ""} ${model?.name || updates.variant || "Vehicle"}`.trim(),
          sort_order: 0,
          is_primary: true
        },
        ...(list[idx].images?.filter(img => !img.is_primary) || [])
      ];
    }

    list[idx] = {
      ...list[idx],
      ...updates,
      make,
      model,
      images,
      updated_at: new Date().toISOString(),
    };

    setVehiclesCache([...list]);
    return list[idx];
  },

  deleteVehicle(id: string): boolean {
    const list = getVehiclesCache();
    const initialLen = list.length;
    const filtered = list.filter(v => v.id !== id && v.slug !== id);
    setVehiclesCache(filtered);
    return filtered.length < initialLen;
  },

  // --- MAKES & MODELS ---
  getMakes(): Make[] {
    return [...makesCache].sort((a, b) => a.sort_order - b.sort_order);
  },

  getModelsByMake(makeId: string): Model[] {
    return modelsCache.filter(m => m.make_id === makeId);
  },

  // --- SITE SETTINGS ---
  getSiteSettings(): SiteSettings {
    return { ...siteSettingsCache };
  },

  updateSiteSettings(settings: Partial<SiteSettings>): SiteSettings {
    siteSettingsCache = { ...siteSettingsCache, ...settings };
    return { ...siteSettingsCache };
  },

  // --- CSV IMPORT UTILITY (TRD Section 21) ---
  importVehiclesCSV(csvContent: string): { total: number; valid: number; failed: number; errors: string[] } {
    const lines = csvContent.trim().split(/\r?\n/);
    if (lines.length < 2) {
      return { total: 0, valid: 0, failed: 0, errors: ["CSV file is empty or missing data rows."] };
    }

    const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
    const requiredHeaders = ['make', 'model', 'year', 'price', 'mileage', 'fuel_type', 'transmission', 'body_type'];
    const missing = requiredHeaders.filter(rh => !headers.includes(rh));

    if (missing.length > 0) {
      return { total: 0, valid: 0, failed: 0, errors: [`Missing required columns: ${missing.join(', ')}`] };
    }

    let validCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const cols = line.split(',').map(c => c.trim());
      const rowData: Record<string, string> = {};
      headers.forEach((h, idx) => {
        rowData[h] = cols[idx] || '';
      });

      try {
        const makeName = rowData['make'];
        const modelName = rowData['model'];
        const year = parseInt(rowData['year'], 10);
        const price = parseFloat(rowData['price']);
        const mileage = parseInt(rowData['mileage'], 10);
        const fuel = (rowData['fuel_type'] || 'PETROL').toUpperCase() as FuelType;
        const trans = (rowData['transmission'] || 'MANUAL').toUpperCase() as TransmissionType;
        const body = (rowData['body_type'] || 'SEDAN').toUpperCase() as BodyType;

        if (!makeName || !modelName || isNaN(year) || isNaN(price) || isNaN(mileage)) {
          failedCount++;
          errors.push(`Row ${i + 1}: Invalid data for make/model/year/price/mileage`);
          continue;
        }

        let makeObj = makesCache.find(m => m.name.toLowerCase() === makeName.toLowerCase());
        if (!makeObj) {
          makeObj = {
            id: `m-${Date.now()}-${i}`,
            name: makeName,
            slug: makeName.toLowerCase().replace(/\s+/g, '-'),
            is_active: true,
            sort_order: makesCache.length + 1,
          };
          makesCache.push(makeObj);
        }

        let modelObj = modelsCache.find(m => m.make_id === makeObj!.id && m.name.toLowerCase() === modelName.toLowerCase());
        if (!modelObj) {
          modelObj = {
            id: `mod-${Date.now()}-${i}`,
            make_id: makeObj.id,
            name: modelName,
            slug: modelName.toLowerCase().replace(/\s+/g, '-'),
            is_active: true,
          };
          modelsCache.push(modelObj);
        }

        const stockNum = `NSCB-CSV-${Date.now().toString().slice(-4)}-${i}`;
        const slug = `${makeName.toLowerCase()}-${modelName.toLowerCase()}-${year}-${Date.now().toString().slice(-4)}`;

        const newCar: Vehicle = {
          id: `v-csv-${Date.now()}-${i}`,
          stock_number: stockNum,
          slug,
          make_id: makeObj.id,
          model_id: modelObj.id,
          make: makeObj,
          model: modelObj,
          variant: rowData['variant'] || 'Standard',
          year,
          price,
          mileage,
          fuel_type: fuel,
          transmission: trans,
          body_type: body,
          color: rowData['color'] || 'White',
          registration_number: rowData['registration_number'] || 'UP 32 XX 0000',
          rto_state: 'UP',
          ownership: '1st Owner',
          description: rowData['description'] || `${year} ${makeName} ${modelName} in excellent condition, inspected by New Sai Car Bazar.`,
          features: ["Air Conditioning", "Power Windows", "Central Locking", "Alloy Wheels"],
          status: 'AVAILABLE',
          is_featured: false,
          is_new_arrival: true,
          is_hot_deal: false,
          images: [
            {
              id: `img-csv-${Date.now()}-${i}`,
              vehicle_id: `v-csv-${Date.now()}-${i}`,
              storage_path: 'csv-imports/car.webp',
              image_url: (rowData['image_url'] && !rowData['image_url'].includes('photo-1549399542-7e3f8b79c341'))
                ? rowData['image_url']
                : getAppropriateCarPhoto(makeName, modelName, body),
              alt_text: `${makeName} ${modelName}`,
              sort_order: 0,
              is_primary: true,
            }
          ]
        };

        const existing = getVehiclesCache();
        setVehiclesCache([newCar, ...existing.filter(v => v.id !== newCar.id)]);
        validCount++;
      } catch (err: any) {
        failedCount++;
        errors.push(`Row ${i + 1}: ${err.message || 'Parse error'}`);
      }
    }

    return {
      total: lines.length - 1,
      valid: validCount,
      failed: failedCount,
      errors,
    };
  },
};
