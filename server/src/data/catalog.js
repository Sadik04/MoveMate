// Reference data for estimates. Kept in code (not the database) because it
// changes rarely and every client needs it: GET /api/catalog serves it.

// Dhaka areas with approximate centre coordinates (latitude, longitude).
const AREAS = [
  ['aftabnagar', 'Aftabnagar', 23.7666, 90.4433],
  ['azimpur', 'Azimpur', 23.7286, 90.3854],
  ['badda', 'Badda', 23.7806, 90.4261],
  ['banani', 'Banani', 23.7937, 90.4066],
  ['banasree', 'Banasree', 23.7639, 90.4400],
  ['baridhara', 'Baridhara', 23.8000, 90.4210],
  ['bashundhara', 'Bashundhara R/A', 23.8193, 90.4526],
  ['dhanmondi', 'Dhanmondi', 23.7465, 90.3760],
  ['farmgate', 'Farmgate', 23.7577, 90.3897],
  ['gulshan', 'Gulshan', 23.7925, 90.4078],
  ['jatrabari', 'Jatrabari', 23.7104, 90.4349],
  ['kafrul', 'Kafrul', 23.7870, 90.3870],
  ['keraniganj', 'Keraniganj', 23.6980, 90.3450],
  ['khilgaon', 'Khilgaon', 23.7516, 90.4335],
  ['lalbagh', 'Lalbagh (Old Dhaka)', 23.7189, 90.3881],
  ['lalmatia', 'Lalmatia', 23.7550, 90.3680],
  ['malibagh', 'Malibagh', 23.7480, 90.4130],
  ['mirpur', 'Mirpur', 23.8223, 90.3654],
  ['mirpur_dohs', 'Mirpur DOHS', 23.8366, 90.3695],
  ['mohakhali', 'Mohakhali', 23.7781, 90.4005],
  ['mohammadpur', 'Mohammadpur', 23.7662, 90.3589],
  ['motijheel', 'Motijheel', 23.7330, 90.4172],
  ['purbachal', 'Purbachal', 23.8429, 90.5133],
  ['rampura', 'Rampura', 23.7612, 90.4214],
  ['savar', 'Savar', 23.8583, 90.2667],
  ['shyamoli', 'Shyamoli', 23.7743, 90.3653],
  ['tejgaon', 'Tejgaon', 23.7639, 90.3918],
  ['tongi', 'Tongi', 23.8915, 90.4023],
  ['uttara', 'Uttara', 23.8759, 90.3795],
  ['wari', 'Wari', 23.7183, 90.4209],
].map(([id, name, lat, lng]) => ({ id, name, lat, lng }));

// Typical load of each home size, before heavy items are added.
const HOME_TYPES = [
  { id: 'studio', label: 'Studio', baseLoadM3: 6, baseCrew: 2 },
  { id: 'one_bhk', label: '1 BHK', baseLoadM3: 10, baseCrew: 2 },
  { id: 'two_bhk', label: '2 BHK', baseLoadM3: 15, baseCrew: 3 },
  { id: 'three_bhk_plus', label: '3 BHK+', baseLoadM3: 24, baseCrew: 4 },
  { id: 'office', label: 'Office', baseLoadM3: 20, baseCrew: 4 },
];

// Heavy items the customer ticks. Each adds volume and a handling fee.
const HEAVY_ITEMS = [
  { id: 'fridge', label: 'Fridge', volumeM3: 0.8, handlingFee: 300 },
  { id: 'sofa', label: 'Sofa', volumeM3: 1.2, handlingFee: 300 },
  { id: 'wardrobe', label: 'Wardrobe', volumeM3: 1.5, handlingFee: 400 },
  { id: 'double_bed', label: 'Double bed', volumeM3: 1.0, handlingFee: 300 },
  { id: 'washing_machine', label: 'Washing machine', volumeM3: 0.6, handlingFee: 250 },
  { id: 'dining_table', label: 'Dining table', volumeM3: 0.9, handlingFee: 250 },
  { id: 'ac_unit', label: 'AC unit', volumeM3: 0.3, handlingFee: 500 },
  { id: 'piano', label: 'Piano', volumeM3: 2.0, handlingFee: 1500 },
];

// Vehicle sizes, smallest first. The first one whose capacity fits the load is chosen.
const VEHICLES = [
  { type: 'pickup', label: 'Pickup (open, 7 ft)', capacityM3: 7, baseFare: 1500, perKm: 40 },
  { type: 'mini_truck', label: 'Mini Truck (7 ft covered)', capacityM3: 12, baseFare: 2500, perKm: 55 },
  { type: 'medium_truck', label: 'Medium Truck (12 ft)', capacityM3: 20, baseFare: 3500, perKm: 70 },
  { type: 'large_truck', label: 'Large Truck (16 ft)', capacityM3: 28, baseFare: 5000, perKm: 90 },
];

// Service zones an agency can cover (agency profile, screen A5).
const SERVICE_ZONES = ['Dhaka North', 'Dhaka South', 'Savar', 'Gazipur', 'Narayanganj', 'Keraniganj'];

const areaById = new Map(AREAS.map((a) => [a.id, a]));
const homeById = new Map(HOME_TYPES.map((h) => [h.id, h]));
const itemById = new Map(HEAVY_ITEMS.map((i) => [i.id, i]));

module.exports = { AREAS, HOME_TYPES, HEAVY_ITEMS, VEHICLES, SERVICE_ZONES, areaById, homeById, itemById };
