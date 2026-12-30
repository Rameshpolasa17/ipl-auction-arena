// Original, franchise-inspired branding (colours + monogram marks). NOT official logos.
// Owner avatars are fictional characters; they do not depict any real person.
const TEAMS = [
  { id: 'CSK', name: 'Chennai Super Kings', city: 'Chennai', primary: '#f8c60b', secondary: '#1a4a8a', accent: '#ffe27a', ink: '#1b1b1b',
    owner: { name: 'Kalyan', title: 'Chairman', skin: '#c68a5a', hair: '#2a2a2a', hairStyle: 'short', glasses: true, beard: false, cap: false } },
  { id: 'MI', name: 'Mumbai Indians', city: 'Mumbai', primary: '#0a4ea3', secondary: '#d1ab3e', accent: '#6fb1ff', ink: '#ffffff',
    owner: { name: 'Nandini', title: 'Owner', skin: '#d9a273', hair: '#1c1410', hairStyle: 'long', glasses: false, beard: false, cap: false } },
  { id: 'RCB', name: 'Royal Challengers Bengaluru', city: 'Bengaluru', primary: '#d1001c', secondary: '#15151a', accent: '#d4af37', ink: '#ffffff',
    owner: { name: 'Vikrant', title: 'Owner', skin: '#b9794c', hair: '#141414', hairStyle: 'spiky', glasses: false, beard: true, cap: false } },
  { id: 'KKR', name: 'Kolkata Knight Riders', city: 'Kolkata', primary: '#3a225d', secondary: '#d4b43a', accent: '#a98be0', ink: '#ffffff',
    owner: { name: 'Devraj', title: 'Co-owner', skin: '#cf9566', hair: '#3b3b3b', hairStyle: 'bald', glasses: true, beard: true, cap: false } },
  { id: 'SRH', name: 'Sunrisers Hyderabad', city: 'Hyderabad', primary: '#f7821b', secondary: '#16161a', accent: '#ffb869', ink: '#111111',
    owner: { name: 'Meera', title: 'CEO', skin: '#c88a5e', hair: '#17110d', hairStyle: 'bun', glasses: true, beard: false, cap: false } },
  { id: 'RR', name: 'Rajasthan Royals', city: 'Jaipur', primary: '#ea1a85', secondary: '#254aa5', accent: '#ff7ac0', ink: '#ffffff',
    owner: { name: 'Anand', title: 'Owner', skin: '#d6a074', hair: '#222', hairStyle: 'short', glasses: false, beard: true, cap: true } },
  { id: 'DC', name: 'Delhi Capitals', city: 'Delhi', primary: '#17449b', secondary: '#ef1b23', accent: '#79a3ff', ink: '#ffffff',
    owner: { name: 'Tara', title: 'Director', skin: '#e0b088', hair: '#4a2a18', hairStyle: 'long', glasses: false, beard: false, cap: false } },
  { id: 'PBKS', name: 'Punjab Kings', city: 'Mohali', primary: '#d71920', secondary: '#c9ccd1', accent: '#ffffff', ink: '#ffffff',
    owner: { name: 'Gurjot', title: 'Owner', skin: '#c58a5c', hair: '#202020', hairStyle: 'spiky', glasses: false, beard: true, cap: false } },
  { id: 'GT', name: 'Gujarat Titans', city: 'Ahmedabad', primary: '#1c2c5b', secondary: '#c8a24a', accent: '#6c86d6', ink: '#ffffff',
    owner: { name: 'Hemant', title: 'Chairman', skin: '#bd8458', hair: '#555', hairStyle: 'short', glasses: true, beard: false, cap: false } },
  { id: 'LSG', name: 'Lucknow Super Giants', city: 'Lucknow', primary: '#1d6fd1', secondary: '#ff8a1f', accent: '#7bc0ff', ink: '#ffffff',
    owner: { name: 'Ishaan', title: 'Owner', skin: '#d19a6c', hair: '#191919', hairStyle: 'short', glasses: false, beard: false, cap: true } },
];
const TEAM_BY_ID = Object.fromEntries(TEAMS.map(t => [t.id, t]));
module.exports = { TEAMS, TEAM_BY_ID };
