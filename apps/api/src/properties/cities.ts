/**
 * The cities we cover, their areas, and how their PIN codes start.
 * The same file is in apps/api/src/properties and apps/web/src/lib. A test checks that they match.
 */
export const CITIES: Record<string, { pin: string; areas: string[] }> = {
  Bengaluru: { pin: '56', areas: ['Bellandur', 'BTM Layout', 'Electronic City', 'HBR Layout', 'Hebbal', 'Hennur', 'HSR Layout', 'Indiranagar', 'Jakkur', 'Kalyan Nagar', 'Koramangala', 'Kothanur', 'Marathahalli', 'Nagavara', 'Rachenahalli', 'RT Nagar', 'Sahakar Nagar', 'Thanisandra', 'Whitefield'] },
  Hyderabad: { pin: '50', areas: ['Ameerpet', 'Begumpet', 'Dilsukhnagar', 'Gachibowli', 'HITEC City', 'Kondapur', 'Kukatpally', 'Madhapur', 'Miyapur', 'Nanakramguda', 'SR Nagar', 'Uppal'] },
  Chennai: { pin: '60', areas: ['Adyar', 'Anna Nagar', 'Guindy', 'Navalur', 'Perungudi', 'Porur', 'Sholinganallur', 'T Nagar', 'Tambaram', 'Thoraipakkam', 'Vadapalani', 'Velachery'] },
  Mumbai: { pin: '40', areas: ['Airoli', 'Andheri East', 'Andheri West', 'Bandra', 'Belapur', 'Borivali', 'Chembur', 'Dadar', 'Ghatkopar', 'Goregaon', 'Malad', 'Powai', 'Thane', 'Vashi', 'Vikhroli'] },
  Pune: { pin: '41', areas: ['Aundh', 'Baner', 'Hadapsar', 'Hinjawadi', 'Karve Nagar', 'Kharadi', 'Kothrud', 'Magarpatta', 'Shivajinagar', 'Viman Nagar', 'Wakad', 'Wagholi'] },
  Delhi: { pin: '11', areas: ['Dwarka', 'GTB Nagar', 'Hauz Khas', 'Janakpuri', 'Karol Bagh', 'Lajpat Nagar', 'Laxmi Nagar', 'Mukherjee Nagar', 'Patel Nagar', 'Rohini', 'Saket', 'Satya Niketan'] },
  Noida: { pin: '20', areas: ['Greater Noida', 'Knowledge Park', 'Sector 15', 'Sector 16', 'Sector 18', 'Sector 50', 'Sector 52', 'Sector 62', 'Sector 63', 'Sector 126', 'Sector 137'] },
  Gurugram: { pin: '12', areas: ['Cyber City', 'DLF Phase 2', 'DLF Phase 3', 'Golf Course Road', 'MG Road', 'Palam Vihar', 'Sector 14', 'Sector 45', 'Sohna Road', 'Udyog Vihar'] },
  Kolkata: { pin: '70', areas: ['Ballygunge', 'Dum Dum', 'Garia', 'Jadavpur', 'New Town', 'Park Street', 'Rajarhat', 'Salt Lake', 'Tollygunge'] },
  Ahmedabad: { pin: '38', areas: ['Bodakdev', 'Bopal', 'Gota', 'Maninagar', 'Navrangpura', 'Prahlad Nagar', 'Satellite', 'Vastrapur'] },
  Kochi: { pin: '68', areas: ['Aluva', 'Edappally', 'Infopark', 'Kakkanad', 'Kaloor', 'Palarivattom', 'Vyttila'] },
  Jaipur: { pin: '30', areas: ['C Scheme', 'Gopalpura', 'Jagatpura', 'Malviya Nagar', 'Mansarovar', 'Raja Park', 'Sitapura', 'Vaishali Nagar'] },
};
export const cityOf = (area: string | null) => (area ? Object.keys(CITIES).find((c) => CITIES[c].areas.includes(area)) : undefined);
