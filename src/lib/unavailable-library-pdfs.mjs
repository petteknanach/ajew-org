// These exact catalog destinations served truncated PDFs that failed to open.
// Keep the edition listed without a download link. A verified replacement URL
// automatically restores access without changing any other edition's status.
const truncatedPdfUrls = new Map([
  ["ב. עי ר' ישראל קרדונר זצוקל.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%91.%20%D7%A2%D7%99%20%D7%A8'%20%D7%99%D7%A9%D7%A8%D7%90%D7%9C%20%D7%A7%D7%A8%D7%93%D7%95%D7%A0%D7%A8%20%D7%96%D7%A6%D7%95%D7%A7%D7%9C.pdf"],
  ["באש ובמים - תולדות מוהרנת.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%91%D7%90%D7%A9%20%D7%95%D7%91%D7%9E%D7%99%D7%9D%20-%20%D7%AA%D7%95%D7%9C%D7%93%D7%95%D7%AA%20%D7%9E%D7%95%D7%94%D7%A8%D7%A0%D7%AA.pdf"],
  ["חיי מוהר''ן תרלד.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%97%D7%99%D7%99%20%D7%9E%D7%95%D7%94%D7%A8''%D7%9F%20%D7%AA%D7%A8%D7%9C%D7%93.pdf"],
  ["חיי מוהר''ן תרעג.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%97%D7%99%D7%99%20%D7%9E%D7%95%D7%94%D7%A8''%D7%9F%20%D7%AA%D7%A8%D7%A2%D7%92.pdf"],
  ["ימי התלאות.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%99%D7%9E%D7%99%20%D7%94%D7%AA%D7%9C%D7%90%D7%95%D7%AA.pdf"],
  ["ימי מוהרנ''ת תרל''ו.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%99%D7%9E%D7%99%20%D7%9E%D7%95%D7%94%D7%A8%D7%A0''%D7%AA%20%D7%AA%D7%A8%D7%9C''%D7%95.pdf"],
  ["ימי מוהרנ''ת תרס''ג.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%99%D7%9E%D7%99%20%D7%9E%D7%95%D7%94%D7%A8%D7%A0''%D7%AA%20%D7%AA%D7%A8%D7%A1''%D7%92.pdf"],
  ["כוכבי אור תרנו.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9B%D7%95%D7%9B%D7%91%D7%99%20%D7%90%D7%95%D7%A8%20%D7%AA%D7%A8%D7%A0%D7%95.pdf"],
  ["כתב יד ר' פנחס מטבריה .pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9B%D7%AA%D7%91%20%D7%99%D7%93%20%D7%A8'%20%D7%A4%D7%A0%D7%97%D7%A1%20%D7%9E%D7%98%D7%91%D7%A8%D7%99%D7%94%20.pdf"],
  ["ליקוטי מוהר''ן דפו''ר.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9C%D7%99%D7%A7%D7%95%D7%98%D7%99%20%D7%9E%D7%95%D7%94%D7%A8''%D7%9F%20%D7%93%D7%A4%D7%95''%D7%A8.pdf"],
  ["ליקוטי מוהר''ן תקפא.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9C%D7%99%D7%A7%D7%95%D7%98%D7%99%20%D7%9E%D7%95%D7%94%D7%A8''%D7%9F%20%D7%AA%D7%A7%D7%A4%D7%90.pdf"],
  ["ליקוטי עצות תקעו.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9C%D7%99%D7%A7%D7%95%D7%98%D7%99%20%D7%A2%D7%A6%D7%95%D7%AA%20%D7%AA%D7%A7%D7%A2%D7%95.pdf"],
  ["ליקוטי עצות תרט.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9C%D7%99%D7%A7%D7%95%D7%98%D7%99%20%D7%A2%D7%A6%D7%95%D7%AA%20%D7%AA%D7%A8%D7%98.pdf"],
  ["ליקוטי_מוהר''ן_תרל''ו_הגהות_ר'_שלמה_וקסלר.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9C%D7%99%D7%A7%D7%95%D7%98%D7%99_%D7%9E%D7%95%D7%94%D7%A8''%D7%9F_%D7%AA%D7%A8%D7%9C''%D7%95_%D7%94%D7%92%D7%94%D7%95%D7%AA_%D7%A8'_%D7%A9%D7%9C%D7%9E%D7%94_%D7%95%D7%A7%D7%A1%D7%9C%D7%A8.pdf"],
  ["ליקוטי_עצות_עברי_טיישט_עצות_מבוארות.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9C%D7%99%D7%A7%D7%95%D7%98%D7%99_%D7%A2%D7%A6%D7%95%D7%AA_%D7%A2%D7%91%D7%A8%D7%99_%D7%98%D7%99%D7%99%D7%A9%D7%98_%D7%A2%D7%A6%D7%95%D7%AA_%D7%9E%D7%91%D7%95%D7%90%D7%A8%D7%95%D7%AA.pdf"],
  ["לקוטי_עצות_המשולש_חלק_ב_www_נחלנובע.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9C%D7%A7%D7%95%D7%98%D7%99_%D7%A2%D7%A6%D7%95%D7%AA_%D7%94%D7%9E%D7%A9%D7%95%D7%9C%D7%A9_%D7%97%D7%9C%D7%A7_%D7%91_www_%D7%A0%D7%97%D7%9C%D7%A0%D7%95%D7%91%D7%A2.pdf"],
  ["לקוטי_עצות_המשולש_חלק_ד_www_נחלנובע.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9C%D7%A7%D7%95%D7%98%D7%99_%D7%A2%D7%A6%D7%95%D7%AA_%D7%94%D7%9E%D7%A9%D7%95%D7%9C%D7%A9_%D7%97%D7%9C%D7%A7_%D7%93_www_%D7%A0%D7%97%D7%9C%D7%A0%D7%95%D7%91%D7%A2.pdf"],
  ["מכניע זדים תרל''ד.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9E%D7%9B%D7%A0%D7%99%D7%A2%20%D7%96%D7%93%D7%99%D7%9D%20%D7%AA%D7%A8%D7%9C''%D7%93.pdf"],
  ["מכניע זדים תרע''ב.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9E%D7%9B%D7%A0%D7%99%D7%A2%20%D7%96%D7%93%D7%99%D7%9D%20%D7%AA%D7%A8%D7%A2''%D7%91.pdf"],
  ["מכתבי מורנת תרע.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%9E%D7%9B%D7%AA%D7%91%D7%99%20%D7%9E%D7%95%D7%A8%D7%A0%D7%AA%20%D7%AA%D7%A8%D7%A2.pdf"],
  ["נחת השולחן תרע.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A0%D7%97%D7%AA%20%D7%94%D7%A9%D7%95%D7%9C%D7%97%D7%9F%20%D7%AA%D7%A8%D7%A2.pdf"],
  ["סידור מקור חכמה חלק א.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A1%D7%99%D7%93%D7%95%D7%A8%20%D7%9E%D7%A7%D7%95%D7%A8%20%D7%97%D7%9B%D7%9E%D7%94%20%D7%97%D7%9C%D7%A7%20%D7%90.pdf"],
  ["סידור מקור חכמה חלק ב.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A1%D7%99%D7%93%D7%95%D7%A8%20%D7%9E%D7%A7%D7%95%D7%A8%20%D7%97%D7%9B%D7%9E%D7%94%20%D7%97%D7%9C%D7%A7%20%D7%91.pdf"],
  ["סיפורי מעשיות חדשים תרס.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A1%D7%99%D7%A4%D7%95%D7%A8%D7%99%20%D7%9E%D7%A2%D7%A9%D7%99%D7%95%D7%AA%20%D7%97%D7%93%D7%A9%D7%99%D7%9D%20%D7%AA%D7%A8%D7%A1.pdf"],
  ["סיפורי מעשיות תרכד.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A1%D7%99%D7%A4%D7%95%D7%A8%D7%99%20%D7%9E%D7%A2%D7%A9%D7%99%D7%95%D7%AA%20%D7%AA%D7%A8%D7%9B%D7%93.pdf"],
  ["סיפורי מעשיות תרמא.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A1%D7%99%D7%A4%D7%95%D7%A8%D7%99%20%D7%9E%D7%A2%D7%A9%D7%99%D7%95%D7%AA%20%D7%AA%D7%A8%D7%9E%D7%90.pdf"],
  ["עלים לתרופה ציגלמן.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A2%D7%9C%D7%99%D7%9D%20%D7%9C%D7%AA%D7%A8%D7%95%D7%A4%D7%94%20%D7%A6%D7%99%D7%92%D7%9C%D7%9E%D7%9F.pdf"],
  ["פנקס חבר.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A4%D7%A0%D7%A7%D7%A1%20%D7%97%D7%91%D7%A8.pdf"],
  ["פרפראות לחכמה דפו''ר.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A4%D7%A8%D7%A4%D7%A8%D7%90%D7%95%D7%AA%20%D7%9C%D7%97%D7%9B%D7%9E%D7%94%20%D7%93%D7%A4%D7%95''%D7%A8.pdf"],
  ["קיצור ליקוטי הלכות תרל''ו.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A7%D7%99%D7%A6%D7%95%D7%A8%20%D7%9C%D7%99%D7%A7%D7%95%D7%98%D7%99%20%D7%94%D7%9C%D7%9B%D7%95%D7%AA%20%D7%AA%D7%A8%D7%9C''%D7%95.pdf"],
  ["קיצור_ליקו''מ_ר'_ישראל_קארדונער.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A7%D7%99%D7%A6%D7%95%D7%A8_%D7%9C%D7%99%D7%A7%D7%95''%D7%9E_%D7%A8'_%D7%99%D7%A9%D7%A8%D7%90%D7%9C_%D7%A7%D7%90%D7%A8%D7%93%D7%95%D7%A0%D7%A2%D7%A8.pdf"],
  ["קנאת ה' צבאות שנת תרפ''ה.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A7%D7%A0%D7%90%D7%AA%20%D7%94'%20%D7%A6%D7%91%D7%90%D7%95%D7%AA%20%D7%A9%D7%A0%D7%AA%20%D7%AA%D7%A8%D7%A4''%D7%94.pdf"],
  ["קנאת_ה'_צבאות_שנת_תרפ_ה_ע_י_ר'_שלמה.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A7%D7%A0%D7%90%D7%AA_%D7%94'_%D7%A6%D7%91%D7%90%D7%95%D7%AA_%D7%A9%D7%A0%D7%AA_%D7%AA%D7%A8%D7%A4_%D7%94_%D7%A2_%D7%99_%D7%A8'_%D7%A9%D7%9C%D7%9E%D7%94.pdf"],
  ["שבחי הרן ושיחות הרן תרסא.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A9%D7%91%D7%97%D7%99%20%D7%94%D7%A8%D7%9F%20%D7%95%D7%A9%D7%99%D7%97%D7%95%D7%AA%20%D7%94%D7%A8%D7%9F%20%D7%AA%D7%A8%D7%A1%D7%90.pdf"],
  ["שבחי הרן ושיחות הרן תרסט.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A9%D7%91%D7%97%D7%99%20%D7%94%D7%A8%D7%9F%20%D7%95%D7%A9%D7%99%D7%97%D7%95%D7%AA%20%D7%94%D7%A8%D7%9F%20%D7%AA%D7%A8%D7%A1%D7%98.pdf"],
  ["שבחי הרן יידיש תרסד.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A9%D7%91%D7%97%D7%99%20%D7%94%D7%A8%D7%9F%20%D7%99%D7%99%D7%93%D7%99%D7%A9%20%D7%AA%D7%A8%D7%A1%D7%93.pdf"],
  ["שבחי הרן עם מפתחות - אבן שתיה.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A9%D7%91%D7%97%D7%99%20%D7%94%D7%A8%D7%9F%20%D7%A2%D7%9D%20%D7%9E%D7%A4%D7%AA%D7%97%D7%95%D7%AA%20-%20%D7%90%D7%91%D7%9F%20%D7%A9%D7%AA%D7%99%D7%94.pdf"],
  ["שבחי הרן תרכ_תרל.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A9%D7%91%D7%97%D7%99%20%D7%94%D7%A8%D7%9F%20%D7%AA%D7%A8%D7%9B_%D7%AA%D7%A8%D7%9C.pdf"],
  ["שיחות הרן תרכד.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A9%D7%99%D7%97%D7%95%D7%AA%20%D7%94%D7%A8%D7%9F%20%D7%AA%D7%A8%D7%9B%D7%93.pdf"],
  ["שיחות_הרן_מסודר_לפי_אב_שנת_תרצו.pdf", "https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/%D7%A9%D7%99%D7%97%D7%95%D7%AA_%D7%94%D7%A8%D7%9F_%D7%9E%D7%A1%D7%95%D7%93%D7%A8_%D7%9C%D7%A4%D7%99_%D7%90%D7%91_%D7%A9%D7%A0%D7%AA_%D7%AA%D7%A8%D7%A6%D7%95.pdf"],
]);

export function isUnavailableLibraryPdf(name, url) {
  return truncatedPdfUrls.has(name) && truncatedPdfUrls.get(name) === url;
}
