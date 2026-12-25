# Room air distribution in a 6.5 m high living space: side-wall jets (A) versus downward ceiling jets (B)

Access warning for the report writer. No PDF could be opened: the session network blocked every host tried (Trox, Titus, ASHRAE, AIVC, Aalborg, PolyU, airfoil.com.au). Except for one PubMed paper read in full, findings come from search-result extracts of the cited documents. Page numbers are therefore mostly missing. Labels used: [FULL TEXT], [EXTRACT], [CALC] = my own calculation, [INFERENCE].

## 1. Which layout is better, A or B?

### Takeaway
A, with cooling and heating angles that differ (cooling about 5-10° up, heating about 25-30° down). B can push warm air down to the seating area, so "warm air will never come down" is not a valid objection to it. B fails mainly in cooling: a concentrated cold jet arrives at head height at about 1.6-1.8 m/s.

### Cited Findings
- [EXTRACT] Systemair describes its AJD jet nozzle with a discharge angle from -30° (heating) to +30° (cooling), set by hand - [Systemair AJD](https://www.systemair.com/en/products/air-distribution-products/diffusers/jet-diffusers/ajd)
- [EXTRACT] Trox DUE swings about 30° up for cold air and 30° down for warm air, with motor drive - [Trox DUE](https://cdn.trox.de/362106860460d9ef/8feb94357b07/DUE-Jet-Nozzle.pdf)
- [EXTRACT] For heating from the ceiling in spaces above 12 ft, a manufacturer's lecture calls buoyancy a challenge and suggests round diffusers, drum louvers or diffusers with some vertical projection - [PHRC / Krueger handout](https://www.phrc.psu.edu/assets/docs/Webinars/PHRC_Webinar_Forced_Air_HVAC_Systems_HANDOUTS.pdf)

### Inferences
| Criterion | A: side wall, 3.3 m | B: ceiling, 6.2 m, straight down |
|---|---|---|
| Cooling, speed in occupied zone | Jet core stays above heads if tilted up slightly | Core 1.6-1.8 m/s at 1.8 m [CALC]. Not acceptable over seating |
| Cooling, load | Upper air can stay warmer | Jet starts in the warm top layer, drags it down and cools the whole height |
| Heating, reach | Needs 25-30° down. Horizontal does not work | Reaches the floor at +7 and +10 K. Margin thin at +16 K |
| Heating, speed | 1.4-2.1 m/s where the core crosses 1.8 m, so aim at a passage and not at a sofa | 1.0-1.4 m/s in a spot about 0.9 m wide |
| Service | Reachable from a normal ladder | Work at 6 m |

- A ceiling system would need another outlet type (swirl or adjustable-pattern diffuser), not a fixed jet. This was not evaluated.
- The upper gallery is occupied. It limits how warm the top may be left, for both options.

### Gaps
- No study was found that compares A and B directly in a house of this height. The ranking rests on calculation plus maker practice. CFD or a maker's selection run would be the next level of proof.

## 2. Standards: speed, draft, ADPI, heating supply temperature

### Takeaway
Design for no more than about 0.2 m/s where people sit in cooling. In heating keep supply no more than 8 K above room temperature and make the jet still reach 0.75 m/s (150 fpm) at 1.4 m (4.5 ft) above the floor. Otherwise ventilation effectiveness is taken as 0.8.

### Cited Findings
- [EXTRACT] ASHRAE 62.1-2019 errata, zone air distribution effectiveness Ez with ceiling return: warm ceiling supply at 15°F (8°C) or more above space gives 0.8. Below 15°F but jet under 150 fpm within 4.5 ft of the floor gives 0.8. Below 15°F and at least 150 fpm within 4.5 ft of the floor gives 1.0 - [ASHRAE 62.1-2019 errata](https://www.ashrae.org/file%20library/technical%20resources/standards%20and%20guidelines/standards%20errata/standards/62.1-2019errata-6-15-2021-.pdf)
- [EXTRACT] The ISO 7730 draft model is valid for 20-26°C, 0.05-0.4 m/s and turbulence 0-70% - [ISO 7730:1994 sample](https://cdn.standards.iteh.ai/samples/14567/8b424422c77b49239f1c385829105f0c/ISO-7730-1994.pdf)
- [EXTRACT] Categories A, B and C are draft rate 10, 20 and 30%. Example limit for category B: 0.21 m/s at 24°C and 40% turbulence - [air distribution guideline](https://wds-service-1258344699.file.myqcloud.com/20/13491/pdf/1689053235127cbe1b82c15f0f7912faa1cc528b0109c.pdf)
- [EXTRACT] Mixed-flow systems typically have turbulence of 30-60% - [EN 16798-2 draft](https://www.din.de/resource/blob/66392/911886c68e3d0917dc03085dcc35f144/tr-16789-2-draft-data.pdf)
- [EXTRACT] ASHRAE 55-2017: above 25.5°C operative, average air speed up to 0.8 m/s (the case without occupant control) - [ASHRAE 55-2017 preview](https://store.accuristech.com/products/preview/1994974)
- [EXTRACT] ASHRAE 55 user's manual: below 22.5°C, limit 0.15 m/s - [2013 user's manual](https://www.scribd.com/document/762500013/ASHRAE-STANDARD-55-USER-S-MANUAL-2013-Edition). Conflict: a 2013 addendum changed the draft limit to 0.2 m/s - [Addendum](https://www.ashrae.org/file%20library/technical%20resources/standards%20and%20guidelines/standards%20addenda/55_2013_b_20141209.pdf). The extracts do not say which text is current.
- [EXTRACT] ASHRAE 55-2010 limits head-to-foot temperature difference to 3 K - [Rees and Haves](https://eprints.whiterose.ac.uk/89703/1/preprint_BldEnvDVCC.pdf)
- [EXTRACT] ADPI is the percentage of measured points within both temperature and velocity comfort ranges, and should not be used for heating - [Titus guidelines](https://www.titus-hvac.com/file/7561/grd_eng_guidelines2018.pdf) (the wording may come from another source in the same result set)
- [EXTRACT] Throw is the distance to a stated speed, usually 150, 100 or 50 fpm (0.75, 0.5, 0.25 m/s) - [Price engineering guide](https://www.academia.edu/38033347/Engineering_Guide_Air_Distribution)
- [EXTRACT] Drop is the vertical distance the lower edge of a horizontal airstream falls by the end of its throw - [ASHRAE Fundamentals 2017, ch. 20](https://handbook.ashrae.org/Handbooks/F17/IP/f17_ch20/f17_ch20_ip.aspx)

### Inferences
- [CALC] Formula (from general knowledge, not seen in an opened document): DR = (34 - ta)(v - 0.05)^0.62 (0.37 v Tu + 3.14). With 24°C and 40% it returns 0.210 m/s for 20%, which matches the cited guideline value.

| Air temp, 40% turbulence | 10% (A) | 20% (B) | 30% (C) | DR at 0.3 m/s |
|---|---|---|---|---|
| 20°C | 0.10 | 0.16 | 0.22 | 45% |
| 22°C | 0.11 | 0.18 | 0.25 | 39% |
| 24°C | 0.13 | 0.21 | 0.29 | 32% |
| 26°C | 0.15 | 0.25 | 0.34 | 26% |

- 62.1 is mainly a non-residential ventilation standard. Here the 8 K rule is evidence about mixing, not a legal requirement.
- A normal split unit may supply +15 to +20 K in heating, above the 8 K rule. High fan speed and a limited supply temperature help both reach and mixing.

### Gaps
- ISO 7730 velocity table (often quoted as 0.12 / 0.19 / 0.24 summer and 0.10 / 0.16 / 0.21 winter), EN 16798-1 text and the ASHRAE 55 curve between 22.5 and 25.5°C could not be verified.
- ADPI number ranges and ASHRAE Applications ch. 58 guidance were not retrieved. One search result stated that ASHRAE restricts entering its publications into AI tools, so the user should check handbook wording in his own copy.

## 3. Nozzle makers

### Takeaway
Makers expect up in cooling and down in heating, by hand, motor or thermal actuator. The best real data point found is Systemair AJD-200: 459 / 558 / 673 m3/h. It is quiet but needs 118-253 Pa.

### Cited Findings
Selection table, Systemair AJD-200 [EXTRACT, seen in two separate searches] - [Systemair product page](https://www.systemair.com/en-us/p/84609)

| Airflow m3/h | Pressure drop Pa | Sound power dB(A) | Sound pressure dB(A), 10 m2 absorption |
|---|---|---|---|
| 459 | 118 | 24 | 20 |
| 558 | 174 | 29 | 25 |
| 673 | 253 | 34 | 30 |

- [EXTRACT] The handbook pairs the same three flows with 20 / 25 / 30 dB(A) for AJD-200-SW - [Handbook AJD](https://stepimassets.blob.core.windows.net/dsassetsprod/A-AJD_HANDBOOK_ENG_GLO_HANDBOOK_AJD_EN_202608_V2.PDF)
- [EXTRACT] AJD-200 article 44597 is marked discontinued with no replacement, so use it as a reference and not as a purchase choice - [Systemair](https://www.systemair.com/en-us/p/84609)
- [EXTRACT] Koolair DF-89 quick table, based on laboratory tests: size 5 at 110 / 140 / 185 m3/h, size 8 at 235 / 305 / 400 m3/h, with about 24 dB(A) sound power at 235 m3/h. Design criteria: 0.2 m/s in the occupied area and no more than 3°C vertical gradient - [Koolair guide](https://www.koolair.com/wp-content/pdf/guia/DF-89_en.pdf), [Koolair catalogue](https://www.koolair.com/wp-content/pdf/cat/DF-89_en.pdf)
- [EXTRACT] Lindab LAD-200: 37 dB(A) sound power and 90 Pa at 100 l/s (360 m3/h). Another example: 400 m3/h, 6 K, 30°, final speed 0.3 m/s, horizontal throw about 23.4 m - [Lindab nozzle theory](https://itsolution.lindab.com/lindabwebproductsdoc/assets/production/NDg2Mjk4MTAtNmJhMC00YWMzLWFhYzgtNWQ2OTExMjQ2ZDdk/5249788483664364782/Theory_nozzles_GLOBAL.pdf?t=92938281)
- [EXTRACT] Trox DUK: 54-1440 m3/h over its sizes, -30 to +30°, supply difference -12 to +20 K - [DUK data sheet](https://cdn.trox.de/ef6865ba7e37aa7f/964d4e453a96/DUK_PD_2025_06_03_DE_en.pdf). Actuator available from size 160 - [Trox DUK page](https://www.trox.de/en/nozzles/duk-20e4787b29bca65f)
- [EXTRACT] Trox TJN: sizes 160-400, 72-3600 m3/h, ±30°, with a thermal actuator using shape memory alloy - [TJN data sheet](https://www.trox.de/downloads/b11b815607a13521/00263940_0.pdf?type=product_info), [TJN listing](https://www.specifiedby.com/trox-uk-ltd/tjn-adjustable-jet-nozzle-for-installation-in-walls-and-on-rectangular-and-circular-ducts)
- [EXTRACT] Schako WDA: cooling to -14 K, heating to +25 K, manual or motor swivel of 20-30° - [Schako WDA](https://schako.com/en/schako-products/long-throw-nozzle-wda/), [German-market page](https://schako.com/de-en/schako-products/long-throw-nozzle-wda/)
- [EXTRACT] Trox DUE-M defines Lmax as the greatest depth a warm stream penetrates vertically downward, tabulated for +5, +10, +15 and +20 K - [Trox DUE-M](https://cdn.trox.de/public/6f886be9d412f4ea/045902e16bbaf542f210e264bf391d7d/type_due-m_02.pdf). Schako and Koolair also publish maximum penetration charts. Downward warm jets are therefore a recognised, selectable case.
- [EXTRACT] Price: at 20°F (11 K) heating multiply vertical-down throw by 0.80 and horizontal throw by 1.20, about 1% per °F - [Price catalogue](https://legacy.priceindustries.com/content/uploads/assets/literature/catalogs/catalog-pages/section%20a/and-catalog-page.pdf). Krueger adds that downward projection changes about 40% between heating and cooling - [ASHRAE Journal column](https://www.krueger-hvac.com/files/white%20papers/article_conditioning_challenges.pdf)

### Inferences
- [CALC] The AJD-200 pressure figures fit an exit speed of about 14 m/s at 459 m3/h, which means an effective opening near 108 mm (assuming all the pressure becomes velocity). "Nominal 200" is not a 200 mm opening. Any calculation that uses nominal diameter must be redone with the maker's effective area.
- [CALC] A true 160 mm opening gives 6.5 m/s and 25 Pa at 467 m3/h, and 7.4 m/s and 33 Pa at 533 m3/h (velocity pressure only).
- 118-174 Pa at the nozzle would use most or all of a 150 Pa ducted unit. Choose a nozzle by effective area so that its loss is about 30-50 Pa.
- One sound figure covers one nozzle. Six equal nozzles add 7.8 dB in total sound power, before duct and unit noise.

### Gaps
- Rows for sizes 160 and 200 in the Trox DUK, TJN, DUE and Schako tables were not readable. Nothing usable was found for Halton, FläktGroup or Titus nozzles.
- No maker statement on mounting height for homes was found.

## 4. Equations and worked numbers

### Takeaway
With a true 160 mm opening, a horizontal cold jet at -12 K falls about 0.9-1.1 m over 6.6 m, and warm horizontal jets rise 0.5-1.5 m and miss the people. A downward warm jet from 6.2 m has a calculated steady depth of 6.2-10.6 m, so it passes 1.8 m at 1.0-1.5 m/s.

### Cited Findings
- [EXTRACT] The path of a horizontal non-isothermal jet is set by the Archimedes number and described by Koestel's (1955) equation - [ASHRAE Fundamentals 2021 SI, ch. 20](https://handbook.ashrae.org/Handbooks/F21/SI/F21_Ch20/F21_Ch20_si.aspx)
- [EXTRACT] A BSRIA document gives a coefficient of 0.052 in its deflection relation (the formula is garbled in the extract) - [BSRIA, AIVC 5953](https://www.aivc.org/sites/default/files/airbase_5953.pdf)
- [EXTRACT] Lindab's deflection relation has the form Y = K2 (X^3 / q^2) dT, the same cubic law - [Lindab LAD](https://itsolution.lindab.com/lindabwebproductsdoc/assets/production/ZWYwY2U5NGItZDU1Ny00ODM1LTk4YmMtN2U4Y2M0ZDZlZDEz/5249789220658870362/LAD_GLOBAL.pdf?t=212165250)
- [EXTRACT] For a jet opposed by buoyancy, steady depth z = 2.46 Fr r0 with r0 the source RADIUS, and first overshoot = 1.45 times that (Turner 1966, Kaye and Hunt 2006, Burridge and Hunt 2012). It holds for Fr of about 3 and above - [Williamson et al. 2011](https://researchonline.jcu.edu.au/21540/4/21540_Williamson_etal_2011AcceptedVersion.pdf), [JFM 2022](https://ses.library.usyd.edu.au/bitstream/handle/2123/29594/JFM2_2022_characterising-entrainment-in-fountains-and-negatively-buoyant-jets.pdf?sequence=1&isAllowed=y) (the extract did not tie each number to one paper)
- [EXTRACT] For vertical compact non-isothermal jets the Shepelev / Grimitlyn equations use a constant 2.5, with minus when buoyancy opposes the jet. Buoyancy is negligible when the local Archimedes number is below 0.1 - [Li, Zhang, Zhivov, ASHRAE CH-93-12-1](https://www.aivc.org/sites/default/files/airbase_6532.pdf)
- [EXTRACT] Helander's 1951 report on downward projection of heated air, cited by Koestel, gives K2 = 6 - [ScienceDirect overview](https://www.sciencedirect.com/topics/engineering/nonisothermal-jet)

### Inferences
Equations used [CALC]:
- Ar = g d dT / (u0^2 T), with T = 295 K, u0 = Q / A, d = opening diameter.
- Horizontal: y / d = 0.065 Ar (x / d)^3. The 0.065 is a commonly quoted value that I could not confirm. With 0.052 multiply y by 0.8.
- Vertical depth: Fr = u0 / sqrt(g (dT / T) r0), z = 2.46 Fr r0.
- Speed: a) numerical integral jet model (entrainment 0.076, centre speed = 2 x mean, still room at one temperature), b) u = (5.9 u0 d / z) [1 - (z / zmax)^2]^(1/3), my reconstruction of the Grimitlyn form. The two agree within about 0.12 m/s.

**Horizontal jet, 160 mm opening, 6.6 m distance, outlet at 3.3 m**

| Q m3/h | dT K | Ar | Vertical shift, Koestel m | Height at 6.6 m, integral model | Core speed there m/s |
|---|---|---|---|---|---|
| 467 | -12 | 0.00153 | -1.12 | 2.21 | 1.0 |
| 467 | +7 | 0.00089 | +0.65 | 3.93 | 1.0 |
| 467 | +10 | 0.00128 | +0.93 | 4.20 | 1.0 |
| 467 | +16 | 0.00205 | +1.49 | 4.75 | 1.1 |
| 533 | -12 | 0.00118 | -0.86 | 2.47 | 1.1 |
| 533 | +7 | 0.00069 | +0.50 | 3.78 | 1.1 |
| 533 | +10 | 0.00098 | +0.72 | 3.99 | 1.1 |
| 533 | +16 | 0.00157 | +1.15 | 4.41 | 1.2 |

A horizontal jet never reaches 1.8 m within 6.6 m in any of these cases, so there is no core speed at 1.8 m. The speed there comes from the jet edge and from the flow after it hits the far wall, which this method does not give.

**Vertical downward from 6.2 m, 160 mm opening (1.8 m level is 4.4 m below the outlet)**

| Q m3/h | dT K | Steady depth m | First overshoot m | Core speed at 1.8 m, integral / Grimitlyn form m/s |
|---|---|---|---|---|
| 467 | -12 | no limit, accelerated | - | 1.6 |
| 467 | +7 | 9.3 | 13.5 | 1.2 / 1.3 |
| 467 | +10 | 7.8 | 11.3 | 1.1 / 1.2 |
| 467 | +16 | 6.2 | 8.9 | 1.0 / 1.1 |
| 533 | -12 | no limit, accelerated | - | 1.8 |
| 533 | +7 | 10.6 | 15.4 | 1.4 / 1.5 |
| 533 | +10 | 8.9 | 12.9 | 1.4 / 1.4 |
| 533 | +16 | 7.0 | 10.2 | 1.2 / 1.3 |

Depths greater than 6.2 m mean the jet hits the floor.

**Opening size changes the answer**

| Effective opening | 467 m3/h, -12 K horizontal, fall at 6.6 m | 467 m3/h, +16 K down, steady depth | Core speed at 1.8 m |
|---|---|---|---|
| 108 mm | 0.34 m | 11.1 m | about 1.9-2.0 m/s |
| 160 mm | 1.12 m | 6.2 m | about 1.0-1.1 m/s |
| 200 mm | 2.19 m | 4.4 m, stops at about 1.8 m height | about 0 |

**Tilting the side-wall jets, 160 mm opening**

| Mode | Angle | Result [CALC] |
|---|---|---|
| Cooling -12 K | 5° up | 2.8-3.0 m high at 6.6 m |
| Cooling -12 K | 10° up | 3.35-3.6 m high at 6.6 m |
| Heating +7 to +16 K | 25° down | Lowest point 0.85-1.8 m. At 467 m3/h and +16 K it only just reaches 1.8 m |
| Heating +7 to +16 K | 30° down | Lowest point 0.2-1.4 m, crosses 1.8 m at 2.7-3.0 m from the wall at 1.6-2.1 m/s |
| Heating | 45° down | Hits the floor 3.5-4.6 m from the wall, 2.4-2.9 m/s at 1.8 m. Too strong near people |

- Real rooms are less favourable to B in heating. The calculation assumes one room temperature. Outlets at 6.2 m sit in the warmest layer, so the jet entrains warm air and then meets cooler, denser air below. Actual depth is smaller, by an amount not quantified here.
- Nozzles placed side by side merge and carry further. Not included.
- 25-30° in heating is enough for a 160 mm opening. A requirement of 35-45° in earlier project calculations is not supported by this model and would raise draft. Recheck it with the chosen nozzle's effective opening.

### Gaps
- The original Koestel, Helander, Shepelev and Turner papers were not opened. Expect roughly ±20-30% on these numbers (my judgement).

## 5. Conditioning only the lower zone, return position, warm-air mixing time

### Takeaway
Leaving the upper air warmer does reduce cooling load. The realistic evidence is about 10-20%, up to 30-40% in second-hand claims for much taller halls. A low return is the sensible compromise for heating. Running for one or two hours does not by itself cure stratification.

### Cited Findings
- [FULL TEXT] According to PubMed, Zhang et al. 2021 measured a 500 m2, 10-12 m high hall with side-wall nozzles at 5.5 m and a return 0.6 m above the floor. 61-66% of the upper-zone load in summer, and 82-84% in winter, still reached the conditioned zone (Table 2, double-zone model). Recommended mixing flow between zones is about 30% of supply flow - [DOI](https://doi.org/10.1177/00368504211036133)
- [FULL TEXT] Same paper: the system ran 12 h before recording. The difference between lower and upper air was smaller in winter than in summer. Winter supply was 30.1-30.6°C - [DOI](https://doi.org/10.1177/00368504211036133)
- [EXTRACT] PolyU thesis, simulation: coil load saving of 11.5-19.9% of space cooling load. Lowering the return grille from ceiling to 0.3 m above the floor changed coil load by up to 17.0% of space load - [PolyU thesis](https://theses.lib.polyu.edu.hk/bitstream/200/7234/1/b2652725x.pdf). A lecture theatre study reports up to 16.5% - [PolyU](https://research.polyu.edu.hk/en/publications/stratified-air-distribution-systems-in-a-large-lecture-theatre-a-/)
- [EXTRACT, second-hand] About 30% and about 40% savings against whole-space conditioning are quoted inside other papers - [Building and Environment 2018](https://www.sciencedirect.com/science/article/abs/pii/S0360132318306152), [Sustainable Cities and Society 2019](https://www.sciencedirect.com/science/article/abs/pii/S221067071930767X) (mapping of each figure to each paper is not certain)
- [EXTRACT] Contrary evidence on low return: in displacement ventilation of large halls a low return made the occupied-zone gradient too large, and ceiling return was best - [Energy and Buildings 2016](https://www.sciencedirect.com/science/article/abs/pii/S0378778816318722). In a 27 m high project CFD also favoured a return above the supply - [Egis](https://www.egis-group.com/all-insights/rethinking-hvac-design-for-high-volume-spaces)
- [EXTRACT] CFD of a low-energy house: supply height affected the gradient more than return height, and raising the return slightly reduced stratification - [CFD simulation](https://www.researchgate.net/publication/283828092_CFD-simulation_of_indoor_climate_in_low_energy_buildings_computational_setup)
- [EXTRACT] Simple experiment: 0.7°C/m without a fan, 0.3°C/m with a destratification fan - [Vernier](https://vernier.com/vernier-ideas/investigating-thermal-stratification-destratification-in-buildings)
- [EXTRACT] Aircraft hangars: 8°C floor-to-ceiling difference can mean up to 38% more heating energy (estimate) - [Energy and Buildings 1995](https://www.sciencedirect.com/science/article/abs/pii/0378778895009663)
- [EXTRACT] Montana house with a cathedral ceiling: stratification was more apparent with forced air than with radiant floor - [REHAU Montana house](https://arch.montana.edu/idl/pdf/RMEH%2005.pdf)

### Inferences
- [CALC from Zhang Table 2] Measured load against the simulated load for full-height conditioning: 52.0 / 65.9 kW and 45.6 / 57.8 kW, about 21% lower in summer. In winter about 9% lower. This compares a measurement with a simulation.
- For this house assume 10-15% at most. The height is 6.5 m and not 10 m or more, the gallery is occupied, and the space is open to the stairs. Do not cut equipment size on this basis.
- Return position. Cooling: a low or mid return, below the jets, leaves the hot top layer alone. A high return pulls that layer into the coil and helps only if hot air must be removed for the gallery. Heating: a low return (about 0.3-0.6 m above the floor) draws the cool floor air and prevents warm air from going straight back. One low return therefore suits both seasons. The evidence is mixed, and supply angle matters more than return height.
- Mixing time. 2,900 m3/h through roughly 470 m3 is about 6 air changes per hour, one pass in about 10 minutes. If the jets reach the floor, mixing takes tens of minutes. If they do not, the layer is a steady state and is renewed all the time, so one or two hours of running mainly warms the top. Walls and floor also take hours to warm.
- A slow reversible ceiling fan is a cheap backup for heating.

### Gaps
- No measured mixing time was found for a double-height home, and no direct low-versus-high return test in heating with side jets.

## 6. Supply and return in one line above a wardrobe

### Takeaway
Workable if the supply is thrown well away and the return is slow. It is not a layout that makers approve without conditions: one maker asks for 915 mm between them, and on a common wall for a 915 mm height difference.

### Cited Findings
- [EXTRACT] Gree: keep 36 in (915 mm) between supply outlet and return inlet. On a common wall one must be 36 in higher than the other - [Gree slim duct manual](https://www.greecomfort.com/assets/our-products/slim-duct/documents/high-static-slim-duct-owner-s-manual-b.pdf)
- [EXTRACT] Toshiba: inlet and outlet ducts must be far enough apart to avoid short circuit, and 1 m may not be sufficient - [Toshiba slim ducted manual](https://toshiba-aircon.com.au/techdocs/uploads/files/Installation%20Manual%20-%20SHDS%20Series%20Mid%20Static%20Ducted-1480311182.pdf)
- [EXTRACT] Building Science Corporation case: no short circuit occurred because supply air was thrown at high pressure - [BSI-138](https://buildingscience.com/sites/default/files/document/bsi-138_the_odd_couple_0_0.pdf)
- [EXTRACT, opinion] Practitioners disagree. Some warn against a common wall except in very small rooms - [GreenBuildingAdvisor](https://www.greenbuildingadvisor.com/question/can-a-c-input-and-return-vents-duct-work-be-on-the-same-wall-and-still-work)

### Inferences
- Rule of thumb, not a standard: at least 1 m edge to edge, throw to 0.25 m/s of at least 75% of the room depth, supply vanes turned away from the return, return face speed no more than about 1.5-2 m/s.
- Heating is the risky season. Slow warm air stays at the ceiling, which is where the return is. Turn vanes down in heating, or place the return low in the side of the wardrobe or by the door.
- Site check: return air should be within about 1 K of the air at 1.1 m height in the room.

### Gaps
- No standard with a minimum indoor distance was found. The installation manual of the unit actually bought governs. Daikin, Mitsubishi Electric and Fujitsu manuals were not found.
