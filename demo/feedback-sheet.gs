// Appends review-mode (?review) answers to this sheet's "feedback" tab.
// Deploy as Web app (Execute as: Me, access: Anyone); the /exec URL goes in the FEEDBACK_URL repo variable.
// Redeploy edits via Manage deployments > edit > New version to keep the URL.
const HEADERS = ["time", "reviewer", "place", "kind", "map shows", "verdict", "comment", "suggested name", "suggested floors", "suggested hours", "lat", "lng", "digipin", "link"];

function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  const book = SpreadsheetApp.getActive();
  const sheet = book.getSheetByName("feedback") || book.insertSheet("feedback");
  if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);
  // anyone can post: cap length, defuse formulas
  const cell = (v) => String(v ?? "").slice(0, 2000).replace(/^[=+\-@]/, "'$&");
  sheet.appendRow([new Date(), ...[d.reviewer, d.place, d.kind, d.shown, d.verdict, d.comment, d.suggested_name, d.suggested_floors, d.suggested_hours, d.lat, d.lng, d.digipin, d.url].map(cell)]);
  return ContentService.createTextOutput("ok");
}
