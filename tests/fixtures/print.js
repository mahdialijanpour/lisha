export const models = {
  sweatshirts: { name: 'دورس', sku: 'LS-CREW-01', price: 4950000, image: 'sweatshirts-front.png' },
  hoodies: {
    name: 'هودی',
    sku: 'LS-HOOD-NOCORD-01',
    price: 4950000,
    image: 'hoodies-front.png',
    drawstrings: false,
  },
};
export const colors = [
  { id: 'lilac', hex: '#c7b0e1', name: 'یاسی' },
  { id: 'cream', hex: '#faf7f0', name: 'شیری' },
  { id: 'black', hex: '#3b3942', name: 'مشکی' },
  { id: 'sage', hex: '#d5dfce', name: 'سبز مریم‌گلی' },
  { id: 'navy', hex: '#202d49', name: 'سورمه‌ای' },
  { id: 'brown', hex: '#6b4538', name: 'قهوه‌ای' },
];
export const sizes = [
  ['S', 52, 66],
  ['M', 56, 70],
  ['L', 60, 74],
  ['XL', 64, 78],
  ['2XL', 68, 80],
];
export const defaultPricing = {
  version: 1,
  mode: 'fixed',
  ratePerCm2: 34,
  mainPrint: 350000,
  smallPrint: 150000,
  hoodPrint: 150000,
};
