// Sample data for screenshots and end-to-end tests. Fictional people.
const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const iso = new Date().toISOString();
const pay = (amount: number | null, due = "", paid = false) => ({ amount, due, paid });
const trip = (o: Record<string, unknown>) => ({
  travellers: [], bookings: [], total: null, deposit: pay(null), balance: pay(null), sicherungsschein: false,
  insurance: "", commission: null, commissionReceived: false, notes: "", tasks: [], statusAt: day(0), created: iso, updated: iso, start: "", end: "", ...o,
});
const task = (id: string, text: string, due = "", done = false) => ({ id, text, due, done, doneAt: done ? iso : "", created: iso });

export function seedData() {
  const clients = [
    { id: "c-anna-weber-01", name: "Anna Weber", phone: "+49 170 1234567", email: "anna@example.com", birthday: `1984-${day(5).slice(5)}`, passportExpiry: day(150), idExpiry: "", prefs: "Window seat, vegetarian", notes: "", created: iso, updated: iso },
    { id: "c-tom-weber-002", name: "Tom Weber", phone: "", email: "", birthday: "", passportExpiry: day(900), idExpiry: "", prefs: "", notes: "", created: iso, updated: iso },
    { id: "c-familie-k-03", name: "Familie Krüger", phone: "+49 89 555 0101", email: "", birthday: "", passportExpiry: "", idExpiry: day(600), prefs: "Two kids (6, 9), needs family room", notes: "", created: iso, updated: iso },
    { id: "c-mehmet-yil-4", name: "Mehmet Yılmaz", phone: "+49 151 9876543", email: "m.yilmaz@example.com", birthday: "", passportExpiry: "", idExpiry: "", prefs: "", notes: "", created: iso, updated: iso },
    { id: "c-sophie-lang-5", name: "Sophie Lang", phone: "", email: "sophie@example.com", birthday: "", passportExpiry: "", idExpiry: "", prefs: "", notes: "", created: iso, updated: iso },
  ];
  const trips = [
    trip({ id: "t-lisbon-000001", clientId: "c-anna-weber-01", travellers: ["c-tom-weber-002"], destination: "Lisbon & Algarve", start: day(19), end: day(29), status: "booked",
      bookings: [{ id: "b1-lisbon-0001", type: "package", supplier: "TUI", ref: "VT-482913" }, { id: "b2-lisbon-0002", type: "flight", supplier: "TAP", ref: "QX7LMP" }],
      total: 384000, deposit: pay(76800, day(-20), true), balance: pay(null, day(-11)), sicherungsschein: true, insurance: "taken", commission: 38400,
      notes: "Prefers morning flights.\nAsk: sea view upgrade worth it?", tasks: [task("k1-lisbon-0001", "Send new flight times", day(-1)), task("k2-lisbon-0002", "Book airport transfer", day(4)), task("k3-lisbon-0003", "Get passport copy", "", true)] }),
    trip({ id: "t-mallorca-00002", clientId: "c-familie-k-03", destination: "Mallorca, Alcúdia", start: day(2), end: day(16), status: "booked",
      bookings: [{ id: "b3-mallorca-001", type: "package", supplier: "FTI", ref: "FT-2291-07" }], total: 512000, deposit: pay(102400, day(-60), true), balance: pay(null, "", true), sicherungsschein: true }),
    trip({ id: "t-norway-000003", clientId: "c-mehmet-yil-4", destination: "Norway fjords cruise", status: "quoted", statusAt: day(-4), start: day(80), end: day(87), total: 289000 }),
    trip({ id: "t-dubai-0000004", clientId: "c-sophie-lang-5", destination: "Dubai", start: day(-3), end: day(4), status: "booked", bookings: [{ id: "b4-dubai-00001", type: "hotel", supplier: "Atlantis", ref: "ATL99812" }], deposit: pay(50000, day(-40), true), balance: pay(null, "", true) }),
    trip({ id: "t-rome-00000005", clientId: "c-sophie-lang-5", destination: "Rome long weekend", status: "inquiry" }),
  ];
  return { clients, trips };
}
