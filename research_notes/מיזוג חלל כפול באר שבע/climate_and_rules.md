# Climate inputs and Israeli rules for air conditioning a private house in Be'er Sheva

**Evidence level, applies to every line below.** On 25.12.2026 no source page could be opened: the session's network settings refused gov.il, nevo, wikisource, knesset, oref, ims, chamber.org.il, daikin.eu and ashrae-meteo.info. Every finding is from the search engine's extract of the linked page, including the Hebrew quotes. Labels:
- **[official text, extract]**: the extract is of a law, regulation or government page. Wording to be confirmed on the page.
- **[secondary]**: commercial, press or aggregator source.
- **[calc]**: own arithmetic.

## 1. Outdoor design conditions

### Takeaway
No ASHRAE, SI or IMS design value for Be'er Sheva was found. 38 C and 3 C remain assumptions. Climate averages do not contradict them, but do not verify them either.

### Cited Findings
- The station is WMO 401910 (LLBS), lat 31.23, lon 34.78, altitude 275 m - [Tutiempo](https://fr.tutiempo.net/climat/1966/ws-401910.html) [secondary]
- ASHRAE 2021 Fundamentals ch. 14 has 0.4 / 1 / 2% cooling data for 9,237 locations - [ASHRAE Journal](https://www.ashrae.org/news/ashraejournal/data-from-more-than-9-000-climate-stations-included-in-2021-handbook-chapter). A newer revision of all tables came with Standard 169 addendum a, approved 28.11.2025 - [ASHRAE 169 addendum a](https://www.ashrae.org/file%20library/technical%20resources/standards%20and%20guidelines/standards%20addenda/169_2021_a_20251231.pdf)
- Mean daily maximum July / August 33.3 / 33.4 C, minimum 20.6 / 21.1 C, January minimum about 7 C (1991-2021) - [climate-data.org](https://en.climate-data.org/asia/israel/south-district/beer-sheva-5418/) [secondary, model based]
- Summer average high 34.7 C, low 21.4 C, relative humidity 38% July, 41% August (1991-2020) - [Wikipedia](https://en.m.wikipedia.org/wiki/Beersheba). Contradicted on humidity by 61% and 64% in [weatherandclimate.com](https://weatherandclimate.com/israel/southern-district/beersheba) [secondary]

### Inferences
- Mean daily range in July is about 12.7 to 13.3 K [calc]. This is a climate mean, not the ASHRAE design daily range.
- 38 C is 3 to 5 K above the mean daily maximum, so it is plausible as a design value, not demonstrably low. Heat waves above 38 C occur.
- Each 1 K outdoors changes the indoor-outdoor difference (14 K) by 7%. That affects only infiltration, glass conduction and opaque conduction, not sun and internal gains [calc].

### Gaps
- 0.4 / 1 / 2% dry bulb, coincident wet bulb, 99.6 / 99% heating dry bulb, design daily range: not found. Look up station 401910 at ashrae-meteo.info or in the ASHRAE Weather Data Viewer.
- No SI 1045, SI 5282 or IMS design temperature for equipment sizing was found.

## 2. Envelope: SI 1045, SI 5282, Ytong

### Takeaway
Be'er Sheva is the representative city of climate zone B (אזור ב'). The required values themselves are unverified, because sources conflict. Wall U 0.6 fits a plain Ytong block wall, but not a wall with uninsulated concrete in it.

### Cited Findings
- "תל אביב ייצגה את תחנות אזור א' ובאר שבע מייצגת שוב את המרכז של אזור ב'" - [zone classification paper](https://gsbsystems.co.il/wp-content/uploads/2017/03/%D7%90%D7%96%D7%95%D7%A8%D7%99%D7%9D-%D7%AA%D7%A8%D7%9E%D7%99%D7%99%D7%9D.pdf) (quoted via search extract, attribution to this file is likely, not confirmed)
- The binding settlement list is SI 1045 part 10 - [legalbedek](https://www.legalbedek.co.il/articles/gsharim-termiim-taken-1045-ovesh) [secondary]
- SI 1045 part 1 covers residential buildings and sets minimum design thermal resistance. SII lists the 2011 edition - [SII](https://www.sii.org.il/he/lobby/standardization/standard-page/?id=3795&atch=9200). The general part (part 0) has amendment 2 of 14/09/2025 - [SII committee page](https://www.sii.org.il/committee-page/?id=5114)
- Minimum wall resistance in zone B, conflicting: 0.7 m2K/W in one commercial source, 0.5 in an older one, 0.86 to 0.9 in a third. Found via [GoldEng](https://goldeng.co.il/hishyv-termi-tiah.html), [Polybid](https://polybid.co.il/Files/%D7%93%D7%95%D7%97%201045%20%D7%AA%D7%A8%D7%9E%D7%99%20-%20%D7%90%D7%99%D7%99%D7%A7%D7%95%D7%A0%D7%A7%D7%A1%2022.12.22-min.pdf), [bonimbayit](https://bonimbayit.co.il/insulated-building-blocks-guide/). The extract did not tie each number to one page. Older roof value for zone B: 0.6, same caveat
- SI 5282 rates homes in seven energy grades by simulation of annual use - [de-eng](https://www.de-eng.co.il/expertise/5282/) [secondary]
- Ytong 22 cm: conductivity 0.109 W/mK dry, 5% added for moisture, R about 1.92 - [probuilder](https://probuilder.co.il/product/%D7%91%D7%9C%D7%95%D7%A7-%D7%90%D7%99%D7%98%D7%95%D7%A0%D7%92-22/) [vendor]. An older source gives R 1.46 for 22 cm, and another a range of 0.11 to 0.16 W/mK

### Inferences
- Block wall U with 0.17 surface resistance, no plaster [calc]:

| Block | conductivity 0.114 | conductivity 0.16 |
|---|---|---|
| 20 cm | 0.52 | 0.70 |
| 22 cm | 0.48 | 0.65 |
| 25 cm | 0.42 | 0.58 |
| 30 cm | 0.36 | 0.49 |

- Uninsulated concrete (columns, beams, safe-room walls) has U around 3 or more. If 20% of the wall were such concrete, the average would be about 1.0, not 0.6. Compute the concrete share separately [calc, generic conductivity 2.1 W/mK].
- SI 1045 minimums are weaker than the assumed 0.6 and 0.45, so meeting the standard does not prove the assumptions.

### Gaps
- Official resistance tables by zone and wall mass, any mandatory glazing U or solar factor, and SI 5282 reference U values: not verified. Glazing 2.2 and SHGC 0.45 need the window supplier's data sheet. Roof 0.45 needs the actual insulation thickness.

## 3. Indoor conditions, rules of thumb, oversizing

### Takeaway
Israeli trade guides use 600 to 800 BTU/h per m2 for a 2.6 to 2.8 m ceiling. They are not valid for a double height space. Manual S-2023 permits limited oversizing: up to 1.30 of the total cooling load for variable speed equipment.

### Cited Findings
- 600 to 800 BTU per m2 in a room with a 2.6 to 2.8 m ceiling, top floor up to +15%, large unshaded west window up to +20% - [hamiktsoan](https://hamiktsoan.com/ac-size-calculator/) and [aiterra](https://www.aiterra.co.il/tools/ac-size-calculator) [secondary, exact page per number not separated]
- Tadiran uses 650 BTU/h per m2, and says room size is set by volume - [Tadiran](https://www.tadiran-group.co.il/horsepower-air-conditioner/) [manufacturer]
- One site uses area x height x 337 BTU - found among the same guides, single source
- Manual S-2023 maximum: 1.15 single speed (1.20 at 24,000 Btu/h or less), 1.25 two speed, 1.30 variable capacity simplified sizing. Minimum: 90% of total and sensible load, 100% of latent - [buildsolver](https://buildsolver.com/blog/manual-s-oversizing-limit-air-conditioner) [secondary]
- 1.3 maximum for variable speed is confirmed independently - [ASHRAE conference paper](https://www.ashrae.org/File%20Library/Conferences/Specialty%20Conferences/Cold%20Climate%202023%20-%20Papers/ASHRAE-D-CCC23-37.pdf). Minimum lowered from 0.95 to 0.90 - [ACCA blog](https://hvac-blog.acca.org/evolving-industry-revised-standard/)
- A 2025 addendum to the size tables is only a proposal - [ACCA addendum C](https://higherlogicdownload.s3.amazonaws.com/ACCA/c6b38bda-2e04-4f93-bd51-7a80525ad936/UploadedImages/Manual_S_Addendum_C_03062025.pdf)

### Inferences
- 600 to 800 BTU/h per m2 = 176 to 234 W/m2. 337 BTU/h per m3 = 99 W/m3 [calc].
- For the 102.2 m2 central space the rule gives 18 to 24 kW, against 12.3 kW calculated. Volume rules inflate it further. Height by itself adds load only through extra wall, glass and infiltration. The upper air layer need not be cooled fully if air is supplied low. So a rule of thumb is not evidence for a larger unit.
- Against 12.35 kW: 14 kW is a ratio of 1.13, inside 1.30. Adding a second 5 kW unit makes 19 kW, a ratio of 1.54, outside it [calc]. If a second unit is justified by airflow, the first should shrink, or the airflow should be solved another way. ACCA is a US guide, not Israeli law.
- Risks of oversizing (engineering knowledge, not sourced here): cycling below minimum modulation, weaker humidity removal, more noise and larger ducts. With dry outdoor air the humidity risk is lower than on the coast.

### Gaps
- No official Israeli indoor design temperature for homes was found. 24 C summer and 21 C winter remain a design choice.

## 4. Who may design, install and connect

### Takeaway
Nothing found requires an HVAC consultant or HVAC plan for a private house. This is absence of evidence from extracts, not a confirmed exemption. Installation is a different matter: a 2025 law requires a licensed refrigeration technician.

### Cited Findings
- חוק הסדרת העיסוק בעבודה במערכת קירור או מיזוג אוויר, התשפ"ה-2025, published 14.1.2025 (ספר החוקים 3349) - [gov.il copy](https://www.gov.il/BlobFolder/service/application-license-work-refrigeration-air-conditioning-system/he/prof-licensure_cooloing-working-law.pdf), [nevo](https://www.nevo.co.il/law_html/law00/232593.htm) [official text, extract]
- The extract reports the wording "לא יבצע אדם עבודה" and "מפעיל לא יפעיל אדם" in refrigeration or AC work without the suitable licence - [osh.org.il copy](https://www.osh.org.il/UploadedImages//03_2025/%D7%A7%D7%99%D7%A8%D7%95%D7%A8%20%D7%9E%D7%99%D7%96%D7%95%D7%92%20%D7%90%D7%95%D7%95%D7%99%D7%A8%20%D7%99%D7%A0%D7%95%D7%90%D7%A8%2025%203349_1.pdf). Section numbers not seen
- Licence grades: grade 1 up to 18 kW cooling, "רישיון דרגה 2 – רישיון לביצוע עבודה במערכת קירור או מיזוג אוויר שתפוקת הקירור שלה עד 70 קילו־ואט", grade 3 any system - [wikisource](https://he.wikisource.org/wiki/%D7%97%D7%95%D7%A7_%D7%94%D7%A1%D7%93%D7%A8%D7%AA_%D7%94%D7%A2%D7%99%D7%A1%D7%95%D7%A7_%D7%91%D7%A2%D7%91%D7%95%D7%93%D7%94_%D7%91%D7%9E%D7%A2%D7%A8%D7%9B%D7%AA_%D7%A7%D7%99%D7%A8%D7%95%D7%A8_%D7%90%D7%95_%D7%9E%D7%99%D7%96%D7%95%D7%92_%D7%90%D7%95%D7%95%D7%99%D7%A8) [official text, extract]
- Electrical work within that licence is limited: "ביצוע עבודת חשמל במערכת החשמל של מערכת קירור או מיזוג אוויר אינטגרלית בלבד" - same source
- Start date conflicts: gov.il describes up to 18 months for existing workers to organise ([gov.il topic page](https://www.gov.il/he/departments/topics/professional-licensure/govil-landing-page) or [service page](https://www.gov.il/he/service/application-license-work-refrigeration-air-conditioning-system), which one not confirmed). A recent press item says a valid licence is needed "החל מ-15 בינואר 2027" ([emess](https://www.emess.co.il/radio/1958803), attribution likely). Others say in force from April or July 2025
- Permit exemption, regulation 19 of תקנות התכנון והבנייה (עבודות ומבנים הפטורים מהיתר), התשע"ד-2014: "התקנת מערכת מיזוג אוויר לרבות פתח במעטפת הבניין, בתפוקה שאינה עולה על 60,000 btu ... פטורה מהיתר ובלבד שיתקיימו אלה" - [nevo](https://www.nevo.co.il/law_html/law01/501_065.htm) [official text, extract]
- SI 1001: "מערכת מיכנית לאיוור מלאכותי תותקן בהתאם לתקן הישראלי, ת״י 1001 חלק 1 – בטיחות אש: מערכות מיזוג אוויר ואוורור" - [permit regulations, wikisource](https://he.wikisource.org/wiki/%D7%AA%D7%A7%D7%A0%D7%95%D7%AA_%D7%94%D7%AA%D7%9B%D7%A0%D7%95%D7%9F_%D7%95%D7%94%D7%91%D7%A0%D7%99%D7%94_(%D7%91%D7%A7%D7%A9%D7%94_%D7%9C%D7%94%D7%99%D7%AA%D7%A8,_%D7%AA%D7%A0%D7%90%D7%99%D7%95_%D7%95%D7%90%D7%92%D7%A8%D7%95%D7%AA)). Provision 7.74.00 requires ducted systems to follow SI 1001, in a part titled "בנינים גבוהים ואחרים" - [saf.co.il](https://www.saf.co.il/noa/law_797). Ducts through fire-rated elements: "יצוידו במדפי אש אוטומטיים" (3.3.1.6) - same regulations
- SI 994 part 1 covers units up to 18 kW, part 4 installation including ducted units, part 5 safe rooms - [hvacr.co.il](https://hvacr.co.il/?ArticleID=108&CategoryID=227), [SII](https://portal.sii.org.il/heb/standardization/teken/?tid=f451bdb3-63f8-41d7-b160-705d258ec555)
- Isolator, regulation 31 of the final circuits regulations 1984: "למכשיר חשמלי קבוע או נייח יותקן מפסק קבוע אשר יתאים לזרם הנקוב של המכשיר. המפסק יהיה נפרד מהמכשיר ויותקן בטווח ראייה ממנו, אלא אם כן ניתן המפסק לנעילה במצב מופסק" - [nevo](https://www.nevo.co.il/law_html/Law01/159_014.htm) [official text, extract]

### Inferences
- 60,000 BTU/h = 17.6 kW. A unit of 14 kW is inside both this limit and licence grade 1. Whether the limit counts per unit or per dwelling was not confirmed.
- A mechanical engineer owner can do the sizing himself as far as anything found shows. Being an engineer does not replace the refrigeration licence or an electrician's licence. Ask the installer for a grade 1 licence number now.
- The feed from the board to the isolator is outside the "integral" wording, so it belongs to a licensed electrician.

### Gaps
- Electricity Law section 6 wording not retrieved. Whether the local authority or permit conditions here ask for an HVAC sheet: check the permit file. Scope of SI 1001 for a detached house: sources conflict (one cites 200 m2). No specific R32 handling regulation found.

## 5. Outdoor units, noise, drains

### Takeaway
Roof placement fits the exemption order of preference. Noise is limited at the neighbour, and condensate must go through an active trap if it enters sewage.

### Cited Findings
- Location, regulation 19: use the place set in the permit. Otherwise "תותקן המערכת כשהיא מוסתרת במסתור הכביסה שנקבע בהיתר או על גג הבניין". Only failing that on an outer wall, not facing the street. The noise regulations 1992 must be met - [nevo](https://www.nevo.co.il/law_html/law01/501_065.htm)
- Noise regulations 1992, section 11: a person shall not "יפעיל אדם ולא ירשה לאחר להפעיל מזגן, מדחס או מכשיר כיוצא באלה" so as to cause strong or unreasonable noise disturbing neighbours - [gov.il](https://www.gov.il/blobFolder/guide/residential_noise/he/noise_noise_prevention_regulations_1992.pdf) [official text, extract, truncated]
- Night is 22:01 to 05:59 (1990 regulations) - [wikisource](https://he.wikisource.org/wiki/%D7%AA%D7%A7%D7%A0%D7%95%D7%AA_%D7%9C%D7%9E%D7%A0%D7%99%D7%A2%D7%AA_%D7%9E%D7%A4%D7%92%D7%A2%D7%99%D7%9D_(%D7%A8%D7%A2%D7%A9_%D7%91%D7%9C%D7%AA%D7%99_%D7%A1%D7%91%D7%99%D7%A8)). Night limit in a home: 40 dB(A) for noise over 30 minutes - [etrog-acoustics](https://www.etrog-acoustics.co.il/index.php/%D7%91%D7%93%D7%99%D7%A7%D7%AA-%D7%A8%D7%A2%D7%A9/%D7%91%D7%93%D7%99%D7%A7%D7%AA-%D7%A8%D7%A2%D7%A9-%D7%9E%D7%96%D7%92%D7%9F) [secondary]. Contradicted by 50 to 55 dB(A) in [govil.ai](https://govil.ai/datasets/%D7%9E%D7%A4%D7%9C%D7%A1%D7%99-%D7%A8%D7%A2%D7%A9-%D7%9E%D7%95%D7%AA%D7%A8%D7%99%D7%9D-%D7%91%D7%97%D7%95%D7%A7-945b3682/) (non-official). 5 dB is added for tonal noise [secondary]
- Drains, regulation 45 of תקנות התכנון והבנייה (תכן הבנייה) (תברואה), התש"ף-2019: "מי מערכות מיזוג אוויר יסולקו באחד מן האופנים" - per regulation 44 "דרך מחסום ריח פעיל", free discharge to a garden area in the plot, a soakaway next to the pipe exit, or an irrigation tank - [nevo](https://www.nevo.co.il/law_html/law01/502_190.htm), [gov.il](https://www.gov.il/files/iplan/construction_regulation/65/) [official text, extract]
- Regulation 43 requires separate systems for sewage, rain and AC drains, but 43(ב) allows AC drains and sewage to share a drain - [gov.il](https://www.gov.il/files/iplan/construction_regulation/65/) [official text, extract, exact page 62 to 67 not confirmed]

### Inferences
- Draining to floor traps in wet rooms matches "מחסום ריח פעיל" as long as the trap receives water all year. AC water stops in winter, so a trap used daily (shower) is safer than one fed only by the AC.
- Design to 40 dB(A) at the neighbour's window, the stricter figure.

### Gaps
- The regulation 19 condition on drain pipes, roof concealment rules in the local plan, and the official decibel table were not read.

## 6. Safe room (ממ"ד)

### Takeaway
Pipes and cables pass only in steel sleeves cast in the wall with a modular sealing system. Do not run an ordinary air duct through the shell. Whether a ducted (hidden) unit is allowed inside is not settled and needs a Home Front Command answer.

### Cited Findings
- "ההכנות יכללו מערכות מודולריות לאטימת מעברי צנרת וכבלים שיותקנו בתוך שרוולי פלדה מתאימים ויצוקים בקיר המרחב המוגן" - civil defence regulations (מפרטים לבניית מקלטים), [nevo](https://www.nevo.co.il/law_html/law01/125_020.htm), text via [fridmanwork](https://www.fridmanwork.com/lawyers539.html). Section number not seen
- "המרחק מדופן השרוול עד לקצה רכיב כלשהו של המרחב המוגן (פינת קיר, תקרה, משקוף, דלת או חלון) לא יפחת מ-15 ס"מ". Between axes of adjacent sleeves or vent pipes: not less than 60 cm. An unused sleeve is closed with a blind seal - same source
- Sleeve inner diameter up to 10 cm and 45 cm between penetrations, per the "Blue Book" as summarised by [zohar-diuk](https://zohar-diuk.co.il/article-blue-book.php) [secondary, conflicts with 60 cm]. The same summary: sealing products must meet SI 5119 part 1 and be approved by the Home Front Command
- "התקנת מזגן במרחב מוגן דירתי, תבוצע על פי הוראות ת"י 994 חלק 5" - regulation 19, [nevo](https://www.nevo.co.il/law_html/law01/501_065.htm)
- Installers say: indoor unit on an inner wall only, wall unit preferred over a mini-central, a drain valve that can be closed in an emergency, and one says central AC may connect through a dedicated 8 inch pipe at the sleeve - [kerenby](https://www.kerenby.co.il/page/%D7%94%D7%AA%D7%A7%D7%A0%D7%AA-%D7%9E%D7%96%D7%92%D7%9F-%D7%91%D7%9E%D7%9E%D7%93), [thermostar](https://www.thermostar.co.il/blog/9530385-%D7%9E%D7%96%D7%92%D7%9F-%D7%91%D7%9E%D7%9E%D7%93), [imazganim](https://www.imazganim.co.il/%D7%90%D7%99%D7%9A-%D7%9E%D7%AA%D7%91%D7%A6%D7%A2%D7%AA-%D7%94%D7%AA%D7%A7%D7%A0%D7%AA-%D7%9E%D7%96%D7%92%D7%9F-%D7%91%D7%9E%D7%9E%D7%93/337) [secondary]

### Inferences
- Lowest risk: a wall unit on an inner wall, with refrigerant, power and drain through the cast sleeve. A thin ducted unit entirely inside the room uses the same sleeve but must not obstruct the filter unit, window or door.

### Gaps
- SI 994 part 5 and the December 2019 penetration specification were not read. Core drilling after casting: not verified, treat as needing approval.

## 7. R32 charge and room size

### Takeaway
For 3 to 4 kg the minimum area is about 6 to 24 m2 depending on the formula. A 102 m2 open space passes all of them. The table in the chosen unit's manual governs.

### Cited Findings
- Amin = (M / (2.5 x LFL^1.25 x h0))^2, h0 = 2.2 m for ceiling units - [TCL manual](https://manuals.plus/tcl/r32-air-conditioner-manual), [Daikin R32 instructions](https://www.daikinmea.com/content/dam/document-library/installation-manuals/ac/R-32%20Additional%20instructions_4PEN414004-1D_2016-10_Installation%20manual_English.pdf)
- LFL of R32 0.307 kg/m3, and Amin = m / (0.75 x LFL x h), equation GG.11 of BS EN 60335-2-40 - [CIBSE Journal](https://www.cibsejournal.com/cpd/modules/2024-09-samr/)
- A simplified limit of one quarter LFL x 2.2 m x area - [Danfoss](https://www.danfoss.com/en/about-danfoss/our-businesses/cooling/refrigerants-and-energy-efficiency/refrigerant-faq-iec/)
- Up to about 1.84 kg of R32 has no minimum area in edition 6 and later. US deviation for ducted systems uses 0.5 x LFL - [hvacadvantage](https://hvacadvantage.com.au/knowledge/tools/a2l-minimum-room-area-method) and similar tools [secondary]

### Inferences
Minimum area in m2 at 2.2 m [calc]:

| Charge | 2.5 LFL^1.25 formula | 0.75 LFL | 0.5 LFL | 0.25 LFL |
|---|---|---|---|---|
| 3.0 kg | 5.7 | 5.9 | 8.9 | 17.8 |
| 3.5 kg | 7.8 | 6.9 | 10.4 | 20.7 |
| 4.0 kg | 10.1 | 7.9 | 11.8 | 23.7 |

- The 0.75 formula may depend on circulation airflow or leak detection, which was not confirmed.
- Risk to check: a joint of the large circuit inside a small closed room, closet or shaft. Keep brazed joints out of them. Bedroom units of 1 to 1.5 HP normally hold less than 1.84 kg, confirm on the data sheet.

### Gaps
- The standard and its ducted unit rules (leak sensor, minimum airflow) were not read. Whether Israel's SI 60335-2-40 matches edition 6 or 7: not found.

## 8. Fresh air

### Takeaway
No binding Israeli fresh air rate for homes was found. ASHRAE 62.2 is a usable target. A recirculating ducted unit supplies no fresh air.

### Cited Findings
- 0.15 L/s per m2 + 3.5 L/s x (bedrooms + 1), whole dwelling, continuous - [askhvac](https://askhvac.ca/compliance-codes/ashrae-62-2-calculator.html), [horizonmaine](https://horizonmaine.com/guides/ashrae-62-2-residential-ventilation/) [secondary, consistent across sources]

### Inferences
- For 193 m2 and 4 bedrooms: 46 L/s, about 167 m3/h [calc]. At a 3 m average height this is about 0.29 air changes/h, so 0.6 already covers it on paper. The central space has a larger height, so its own rate is lower still.
- A tight new house may leak much less than 0.6 with windows shut. Then the cooling estimate is conservative, but fresh air is not assured.

### Gaps
- SI 6210: no result described it. Its subject and relevance are unknown. No source verified 0.6 air changes/h for Israeli homes.
