// Usual T20 batting slot (1 = opener ... 11 = last man) for well-known players, from general knowledge of how they bat for their sides.
// Unknown players get a slot from their role and skill (see defaultPos in tournament.js). Unofficial.
const POS = {
  // openers
  'Rohit Sharma': 1, 'Jos Buttler': 1, 'Yashasvi Jaiswal': 1, 'Abhishek Sharma': 1, 'Travis Head': 1, 'Phil Salt': 1, 'Jake Fraser-McGurk': 1, 'Sunil Narine': 1, 'Ruturaj Gaikwad': 1.5, 'Devon Conway': 1, 'Quinton de Kock': 1, 'Ishan Kishan': 1.5,
  'Sai Sudharsan': 1, 'KL Rahul': 1.5, 'Finn Allen': 1, 'Ryan Rickelton': 1, 'Prithvi Shaw': 1, 'Vaibhav Suryavanshi': 1, 'Priyansh Arya': 1, 'Ayush Mhatre': 1, 'Jonny Bairstow': 1, 'Mayank Agarwal': 1, 'Rahmanullah Gurbaz': 1,
  'Tim Seifert': 1, 'Ben Duckett': 1, 'Tom Banton': 1, 'Pathum Nissanka': 1, 'Virat Kohli': 2, 'Shubman Gill': 1.5, 'Sanju Samson': 2, 'Venkatesh Iyer': 2.5, 'Aiden Markram': 2.5, 'Rachin Ravindra': 2.5, 'Will Jacks': 3, 'Mitchell Marsh': 2.5,
  'Ajinkya Rahane': 2.5, 'Devdutt Padikkal': 2.5, 'Rahul Tripathi': 3, 'Deepak Hooda': 5, 'Jacob Bethell': 3, 'Shikhar Dhawan': 1, 'David Warner': 1, 'Faf du Plessis': 1.5, 'Kusal Mendis': 3, 'Jordan Cox': 3, 'Tom Moores': 3,
  // top / middle order
  'Suryakumar Yadav': 3.5, 'Tilak Varma': 3.5, 'Rajat Patidar': 3.5, 'Shreyas Iyer': 4, 'Karun Nair': 3.5, 'Nitish Rana': 3.5, 'Harry Brook': 4, 'Daryl Mitchell': 4.5, 'Glenn Phillips': 5, 'Riyan Parag': 4.5, 'Rishabh Pant': 4.5, 'Nicholas Pooran': 4.5,
  'Cameron Green': 4, 'Steve Smith': 3, 'Jamie Smith': 4, 'Matthew Short': 3, 'Josh Inglis': 4.5, 'Liam Livingstone': 5, 'Heinrich Klaasen': 5.5, 'Glenn Maxwell': 5.5, 'Marcus Stoinis': 5.5, 'Hardik Pandya': 5.5, 'Shivam Dube': 5.5, 'Nitish Kumar Reddy': 5,
  'Moeen Ali': 5.5, 'Ben Stokes': 5, 'Mitchell Santner': 8, 'Sam Curran': 7, 'Jitesh Sharma': 6, 'Tristan Stubbs': 6, 'Dhruv Jurel': 6.5, 'Andre Russell': 6.5, 'Kieron Pollard': 6, 'Rinku Singh': 6.5, 'Shimron Hetmyer': 6.5, 'David Miller': 6.5,
  'Rovman Powell': 6.5, 'Shashank Singh': 6.5, 'Ashutosh Sharma': 7, 'Tim David': 7, 'MS Dhoni': 7, 'Ravindra Jadeja': 7, 'Naman Dhir': 6.5, 'Abdul Samad': 7, 'Rahul Tewatia': 7, 'Sameer Rizvi': 6, 'Washington Sundar': 6.5, 'Axar Patel': 6.5,
  'Krunal Pandya': 7, 'Marco Jansen': 8, 'Romario Shepherd': 8, 'Shardul Thakur': 8, 'Jason Holder': 8, 'Azmatullah Omarzai': 7.5, 'Ramandeep Singh': 7, 'Harpreet Brar': 8.5, 'Dewald Brevis': 5, 'Ayush Badoni': 5.5, 'Nehal Wadhera': 4.5,
  'Angkrish Raghuvanshi': 3, 'Manish Pandey': 4, 'Anuj Rawat': 3, 'Robin Minz': 5, 'Kumar Kushagra': 6, 'Shai Hope': 3,
};
module.exports = { POS };
