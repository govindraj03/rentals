/** The same list is in apps/api/src/hub/states.ts. A test checks that they match. */
export const STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
  'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

/** Roughly where the middle of each area is, as [north, east]. Good enough to name an area and place it on our own drawing, not for directions. */
export const SPOTS: Record<string, Record<string, [number, number]>> = {
  Bengaluru: { Bellandur: [12.926, 77.676], 'BTM Layout': [12.917, 77.61], 'Electronic City': [12.845, 77.66], 'HBR Layout': [13.036, 77.632], Hebbal: [13.036, 77.597], Hennur: [13.04, 77.645], 'HSR Layout': [12.912, 77.645], Indiranagar: [12.978, 77.641], Jakkur: [13.078, 77.607], 'Kalyan Nagar': [13.022, 77.64], Koramangala: [12.935, 77.624], Kothanur: [13.062, 77.649], Marathahalli: [12.959, 77.697], Nagavara: [13.043, 77.618], Rachenahalli: [13.061, 77.622], 'RT Nagar': [13.022, 77.595], 'Sahakar Nagar': [13.063, 77.587], Thanisandra: [13.057, 77.634], Whitefield: [12.97, 77.75] },
  Hyderabad: { Ameerpet: [17.437, 78.448], Begumpet: [17.444, 78.466], Dilsukhnagar: [17.369, 78.525], Gachibowli: [17.44, 78.349], 'HITEC City': [17.447, 78.376], Kondapur: [17.469, 78.358], Kukatpally: [17.495, 78.399], Madhapur: [17.448, 78.391], Miyapur: [17.497, 78.357], Nanakramguda: [17.417, 78.343], 'SR Nagar': [17.442, 78.442], Uppal: [17.405, 78.559] },
  Chennai: { Adyar: [13.001, 80.257], 'Anna Nagar': [13.085, 80.21], Guindy: [13.007, 80.213], Navalur: [12.846, 80.226], Perungudi: [12.965, 80.246], Porur: [13.038, 80.157], Sholinganallur: [12.901, 80.228], 'T Nagar': [13.042, 80.234], Tambaram: [12.925, 80.118], Thoraipakkam: [12.942, 80.236], Vadapalani: [13.05, 80.212], Velachery: [12.979, 80.221] },
  Mumbai: { Airoli: [19.158, 72.999], 'Andheri East': [19.116, 72.872], 'Andheri West': [19.136, 72.827], Bandra: [19.06, 72.836], Belapur: [19.018, 73.039], Borivali: [19.231, 72.857], Chembur: [19.062, 72.9], Dadar: [19.018, 72.844], Ghatkopar: [19.086, 72.908], Goregaon: [19.166, 72.85], Malad: [19.187, 72.848], Powai: [19.118, 72.906], Thane: [19.218, 72.978], Vashi: [19.077, 72.999], Vikhroli: [19.111, 72.928] },
  Pune: { Aundh: [18.558, 73.807], Baner: [18.559, 73.787], Hadapsar: [18.497, 73.942], Hinjawadi: [18.591, 73.739], 'Karve Nagar': [18.489, 73.821], Kharadi: [18.552, 73.941], Kothrud: [18.507, 73.807], Magarpatta: [18.517, 73.929], Shivajinagar: [18.531, 73.845], 'Viman Nagar': [18.568, 73.914], Wakad: [18.599, 73.763], Wagholi: [18.581, 73.983] },
  Delhi: { Dwarka: [28.592, 77.046], 'GTB Nagar': [28.698, 77.207], 'Hauz Khas': [28.549, 77.2], Janakpuri: [28.622, 77.088], 'Karol Bagh': [28.651, 77.19], 'Lajpat Nagar': [28.568, 77.243], 'Laxmi Nagar': [28.631, 77.278], 'Mukherjee Nagar': [28.711, 77.211], 'Patel Nagar': [28.65, 77.166], Rohini: [28.736, 77.113], Saket: [28.524, 77.207], 'Satya Niketan': [28.588, 77.169] },
  Noida: { 'Greater Noida': [28.474, 77.504], 'Knowledge Park': [28.46, 77.495], 'Sector 15': [28.585, 77.311], 'Sector 16': [28.578, 77.317], 'Sector 18': [28.57, 77.326], 'Sector 50': [28.57, 77.364], 'Sector 52': [28.588, 77.363], 'Sector 62': [28.628, 77.365], 'Sector 63': [28.627, 77.381], 'Sector 126': [28.544, 77.331], 'Sector 137': [28.506, 77.409] },
  Gurugram: { 'Cyber City': [28.495, 77.089], 'DLF Phase 2': [28.488, 77.088], 'DLF Phase 3': [28.493, 77.095], 'Golf Course Road': [28.457, 77.098], 'MG Road': [28.48, 77.08], 'Palam Vihar': [28.508, 77.037], 'Sector 14': [28.472, 77.045], 'Sector 45': [28.445, 77.066], 'Sohna Road': [28.416, 77.041], 'Udyog Vihar': [28.502, 77.083] },
  Kolkata: { Ballygunge: [22.527, 88.365], 'Dum Dum': [22.622, 88.416], Garia: [22.463, 88.387], Jadavpur: [22.497, 88.371], 'New Town': [22.581, 88.471], 'Park Street': [22.553, 88.353], Rajarhat: [22.62, 88.449], 'Salt Lake': [22.58, 88.415], Tollygunge: [22.498, 88.345] },
  Ahmedabad: { Bodakdev: [23.041, 72.512], Bopal: [23.034, 72.465], Gota: [23.1, 72.541], Maninagar: [22.997, 72.6], Navrangpura: [23.037, 72.561], 'Prahlad Nagar': [23.012, 72.51], Satellite: [23.027, 72.525], Vastrapur: [23.039, 72.531] },
  Kochi: { Aluva: [10.108, 76.352], Edappally: [10.025, 76.308], Infopark: [10.011, 76.363], Kakkanad: [10.016, 76.341], Kaloor: [9.995, 76.292], Palarivattom: [10.005, 76.306], Vyttila: [9.967, 76.318] },
  Jaipur: { 'C Scheme': [26.911, 75.8], Gopalpura: [26.87, 75.795], Jagatpura: [26.823, 75.865], 'Malviya Nagar': [26.855, 75.815], Mansarovar: [26.854, 75.768], 'Raja Park': [26.897, 75.827], Sitapura: [26.777, 75.838], 'Vaishali Nagar': [26.911, 75.743] },
};

const MOST_KM = 15;
/** The area closest to a position, or nothing when it isn't in a city we cover. It runs on the person's own phone. */
export function nearest(north: number, east: number) {
  const all = Object.entries(SPOTS).flatMap(([city, areas]) => Object.entries(areas).map(([area, [n, e]]) => ({ city, area, km: Math.hypot((n - north) * 111, (e - east) * 111 * Math.cos(north * Math.PI / 180)) })));
  const best = all.reduce((a, b) => (b.km < a.km ? b : a));
  return best.km <= MOST_KM ? { city: best.city, area: best.area } : null;
}

/** Where each area goes on our drawing, from 0 to 100 each way. The areas in `named` are moved apart until their labels don't cover each other. */
export function layOut(city: string, named: string[]) {
  const spots = Object.entries(SPOTS[city]), ns = spots.map(([, [n]]) => n), es = spots.map(([, [, e]]) => e);
  const scale = (v: number, all: number[], from: number, to: number) => from + (v - Math.min(...all)) / (Math.max(...all) - Math.min(...all)) * (to - from);
  const at = new Map(spots.map(([area, [n, e]]) => [area, { x: scale(e, es, 14, 86), y: scale(-n, ns.map((v) => -v), 9, 91) }]));
  const moving = named.flatMap((a) => at.get(a) ?? []);
  const WIDE = 28, TALL = 15; // The room a bubble with its name needs on a small phone.
  for (let turn = 0; turn < 200; turn++) {
    for (const [i, a] of moving.entries()) for (const b of moving.slice(i + 1)) {
      const x = WIDE - Math.abs(a.x - b.x), y = TALL - Math.abs(a.y - b.y);
      if (x <= 0 || y <= 0) continue;
      // Along whichever way is shorter.
      if (y / TALL <= x / WIDE) { const d = (a.y <= b.y ? 1 : -1) * y / 2; a.y -= d; b.y += d; } else { const d = (a.x <= b.x ? 1 : -1) * x / 2; a.x -= d; b.x += d; }
    }
    for (const p of moving) { p.x = Math.min(86, Math.max(14, p.x)); p.y = Math.min(91, Math.max(9, p.y)); }
  }
  return at;
}
