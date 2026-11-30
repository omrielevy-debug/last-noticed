// Shared by the form (index.html) and the screen (screen.html).

// After deploying the Google Apps Script (see apps-script/Code.gs), paste its Web app URL here.
window.API_URL = 'https://script.google.com/macros/s/AKfycbxJRBp8EZT0d_kIG6EVtJ4sGHg0AARE8m8V-LSo-bmQ3UbPVL6BAy-PGn3ub4wLKyQa/exec';

// The twelve objects, in the mixed order the form shows them.
window.ITEMS = [
  { key: 'clock',      name: 'השעון על הקיר' },
  { key: 'siphon',     name: 'הסיפון מתחת לכיור' },
  { key: 'doorbell',   name: 'פעמון הדלת' },
  { key: 'fridge',     name: 'האור במקרר' },
  { key: 'toothbrush', name: 'מברשת השיניים' },
  { key: 'crossing',   name: 'כפתור המעבר ברמזור' },
  { key: 'kettle',     name: 'הקומקום' },
  { key: 'breaker',    name: 'מפסק הפחת' },
  { key: 'doormat',    name: 'השטיח בכניסה' },
  { key: 'remote',     name: 'הנורית בשלט' },
  { key: 'lamp',       name: 'המנורה ליד המיטה' },
  { key: 'signs',      name: 'שלטי ההכוונה ברחוב' }
];

// Answer codes: the higher the number, the longer since anyone noticed.
window.ANSWERS = ['היום', 'השבוע', 'החודש', 'רק כשהתקלקל', 'לא זוכר'];
