# Duct length, flexible duct losses and the plant room (ducted unit 14-18 kW, 2,000-3,200 m3/h)

**Evidence status, applies to the whole file.** No document was opened. Four fetches (osti.gov, core.ac.uk, carrier.com, basc.pnnl.gov) were refused by the network. Every sourced figure below is a **search extract, document not opened** (marked [SE]). Where the search tool returned several pages in one summary, the link is the page the summary most clearly pointed to. Lines marked [CALC] are the researcher's own arithmetic, not a source.

## 1. Is there an absolute maximum duct length, or is it set by static pressure?

### Takeaway
No general maximum was found. In the ACCA Manual D method, length is a result of the static pressure budget. Some manufacturers and national guides do state fixed limits, so the manual of the selected unit must be checked. Runs of 1-10 m are inside normal practice if the duct is sized and stretched properly.

### Cited Findings
- [SE] Available static pressure = blower external static pressure minus component losses (coil, filter, grilles, dampers). Friction rate = ASP x 100 / total effective length - [ACHR News](https://www.achrnews.com/articles/151912-what-friction-rate-should-we-use-when-designing-a-residential-duct-system)
- [SE] Total effective length = measured length + equivalent length of fittings, for the most restrictive supply run plus the most restrictive return run, not the sum of all ducts - [Energy Vanguard](https://www.energyvanguard.com/blog/duct-design-3-total-effective-length/)
- [SE] A Carrier ducted manual (42K-72K Btu/h class) gives "longest distance of air supply" 8 m and maximum supply height 6.5 m - [Carrier IOM](https://www.carrier.com/commercial/en/ae/media/ClassiCool%20%2060-72-84-90%20R410A%20-%20IOM_tcm478-51422.pdf). The search result did not show which Carrier file the line came from, or whether it means duct length or duct plus throw.
- [SE] Conflicting example, same brand: a Carrier inverter ducted brochure gives max static 200 Pa, longest air supply about 40 m, max supply height 6.5 m, with no capacity stated - [distributor copy](https://www.solarx360.co.nz/site_files/32924/upload_files/AirCon_ProductBrochureCarrierSHDSSHDVDucted(1).pdf?dl=1)
- [SE] UK: flexible duct for dwelling ventilation fans is limited to 1.5 m, for short final connections - [LABC Warranty](https://www.labcwarranty.co.uk/technical-blog/insulating-extraction-ducts). A supplier guide citing the 2010 edition of Approved Document F gives 300 mm for MVHR - [Domus guide](https://bpcventilation.com/cdn/shop/files/Specification_Guide_Oct_2019.pdf). These rules are for ventilation, not cooling ducts, and are not Israeli requirements.
- [SE] DW/144 is a UK sheet metal duct specification. Its low pressure class goes up to 500 Pa - [BESA](https://www.thebesa.com/besa-blogs/ductwork-specification-guide)
- [SE] US institutional project specifications cap flexible duct at 48 inch (1.2 m) or 6 ft (1.8 m). Those are owner rules, not codes. The search summary did not state which file holds which number - examples of such specifications: [Univ. of Arizona](https://dc.ufs.arizona.edu/sites/default/files/2026-05/Section-15840-Ductwork-04.26.pdf), [Washington Univ.](https://facilities.med.wustl.edu/app/uploads/2019/10/12_Ductwork.pdf)

### Inferences
- The 8 m versus 40 m contrast fits a limit that depends on the fan, not on physics of ducts in general. This is an interpretation.
- Conservative good practice: rigid insulated metal (or duct board) for the main part, and flex only for the last 1-2 m. This follows the direction of the UK and owner rules above.
- A 1 m and a 10 m run on one plenum will not share air evenly. The short runs need balancing dampers.

### Gaps
- The "6 diameters" limit often attributed to DW/144 was **not confirmed** in two searches. Do not cite it as fact.
- No source literally says "Manual D has no maximum length". The statement is an inference from the method.
- Manual D appendices, ASHRAE Duct Design chapter and the ADC Green Book were not read.

## 2. Pressure loss of flexible duct, stretched versus compressed

### Takeaway
How well the flex is pulled matters more than whether the run is 3 m or 10 m. Use x2 at 15% and x4 at 30% as the optimistic case, and up to about x10 for a compressed and sagging duct.

### Cited Findings
- [SE] LBNL (Abushakra, Walker, Sherman) tested 150, 200 and 250 mm spiral wire flex. Moderate compression typical of field work can raise pressure drop by a factor of 4, further compression by close to 10. The correction depends on duct size, so the single ASHRAE curve is not accurate - [LBNL](https://eta-publications.lbl.gov/publications/compression-effects-pressure-loss), [OSTI](https://www.osti.gov/biblio/836654)
- [SE] Test points were 0% (maximum stretch), 4%, 15%, 30% and 45% - [OSTI PDF](https://www.osti.gov/servlets/purl/836654)
- [SE] Rule of thumb: x2 at 15% compression, x4 at 30%. The same author reads the Texas A&M data as worse, about x10 for joist supported flex at 30% - [Green Building Advisor](https://greenbuildingadvisor.com/article/the-science-of-air-flow-in-flex-duct)
- [SE] Texas A&M (Weaver, Culp) tested 6, 8 and 10 inch flex on a flat board and on 1.5 inch joists at 24 inch centres. Some configurations lose more than ten times as much as rigid or fully stretched duct - [Texas A&M thesis](https://core.ac.uk/download/147126822.pdf)
- [SE] About 4% is the natural relaxed state, so it is the practical "well installed" baseline - [Fu et al.](https://ira.lib.polyu.edu.hk/bitstream/10397/103044/1/Fu_Investigation_Pressure_Drop.pdf)
- [SE] Manufacturer example, insulated 200 mm, stretched: 2.4 Pa/m at 500 m3/h (that is 4.4 m/s [CALC]) - [Isovent 605](https://saudi.ventilation-system.com/series/isovent-605)

### Inferences
[CALC] Darcy-Weisbach with Colebrook, air 1.2 kg/m3. "Stretched" uses roughness 0.9 to 3 mm (assumed). Check: at 200 mm and 500 m3/h this gives about 1.8-2.6 Pa/m, which brackets the 2.4 Pa/m manufacturer value. The x2 / x4 / x10 columns multiply the lower stretched value, so they are not worst case.

| Diameter | Velocity m/s | Flow m3/h | Smooth metal Pa/m | Flex stretched Pa/m | x2 (15%) | x4 (30%) | x10 (30% + sag) |
|---|---|---|---|---|---|---|---|
| 200 mm | 2.5 | 283 | 0.45 | 0.6-0.8 | 1.2 | 2.4 | 6.0 |
| 200 mm | 3 | 339 | 0.63 | 0.9-1.2 | 1.7 | 3.4 | 8.6 |
| 200 mm | 4 | 452 | 1.06 | 1.5-2.1 | 3.0 | 6.0 | 15 |
| 200 mm | 5 | 565 | 1.60 | 2.3-3.3 | 4.6 | 9.3 | 23 |
| 250 mm | 2.5 | 442 | 0.34 | 0.5-0.6 | 0.9 | 1.8 | 4.5 |
| 250 mm | 3 | 530 | 0.48 | 0.6-0.9 | 1.3 | 2.6 | 6.4 |
| 250 mm | 4 | 707 | 0.81 | 1.1-1.6 | 2.2 | 4.5 | 11 |
| 250 mm | 5 | 884 | 1.22 | 1.7-2.5 | 3.5 | 6.9 | 17 |

- [CALC] A 10 m run of 250 mm at 3 m/s: about 6-9 Pa stretched, 13 Pa at x2, 26 Pa at x4, 64 Pa at x10. The first two are easy for any unit in the 50-200 Pa range. The last uses up a 50 Pa unit by itself.
- [CALC] Number of equal round ducts at 3 m/s: 2,000 m3/h needs 6 x 200 mm or 4 x 250 mm. 2,600 needs 8 x 200 or 5 x 250. 3,200 needs 10 x 200 or 6 x 250.

### Gaps
- The published equations and Pa/m tables of LBNL and Texas A&M were not reachable, so the multipliers per diameter (200 versus 250 mm) are unknown here. The table is a calculation, not measured data.

## 3. Velocities, bends, takeoffs, supports and sag

### Takeaway
For a quiet home aim for about 3 m/s in main ducts, 2.5 m/s in branches and 2 m/s or less at the runout. US residential practice accepts 3.6-4.6 m/s in trunks. Bends of at least one diameter radius (1.5 preferred), supports every 1.2 m, vertical supports every 1.8 m.

### Cited Findings
- [SE] Residential practice: trunks 700-900 fpm (3.6-4.6 m/s), branches 500-700 fpm (2.5-3.6 m/s), return grille face 500 fpm (2.5 m/s) or lower - [HVACR School](https://hvacrschool.com/air-velocity-quick-tips/)
- [SE] Domestic bedroom, noise rating 25: main 3.0, branch 2.5, runout under 2.0 m/s - [Scribd copy of a noise table](https://es.scribd.com/document/530860381). Secondary copy, original not identified.
- [SE] The same copy gives RC(N) 25 limits in shafts or above drywall ceilings: main 8.6 rectangular / 12.7 round, branch 6.9 / 10.2, runout 4.3 / 6.4 m/s, and outlet free opening about 1.8 supply / 2.2 return m/s - [Scribd copy](https://es.scribd.com/document/530860381). These far higher numbers rely on a ceiling or shaft enclosure and conflict with the domestic table. For an exposed or lightly enclosed home duct, use the lower set.
- [SE] Bend radius at least one duct diameter (ADC wording) - [PNNL](https://basc.pnnl.gov/resource-guides/no-kinks-or-sharp-bends-flex-duct-installation). A stricter project specification asks for 1.5 diameters - [Univ. of Kentucky](https://uky.edu/cpmd/download/file/fid/78602)
- [SE] Horizontal support at most every 4 ft (1.2 m), sag at most 1/2 inch per foot (about 42 mm per m), straps at least 1.5 inch (38 mm) wide - [Energy Vanguard](https://www.energyvanguard.com/blog/57709/How-to-Install-Flex-Duct-Properly). Other guides say 5 ft or 3 ft, and the stricter or the manufacturer's value governs.
- [SE] Vertical flex supported at least every 6 ft (1.8 m) - [PNNL](https://basc.pnnl.gov/resource-guides/support-intervals-flex-ducts)
- [SE] Installed length should not exceed the measured span by more than 4% - [PNNL](https://basc.pnnl.gov/resource-guides/no-excessive-coiled-or-looped-flex-ducts)
- [SE] One installation guide puts a gradual 45 degree flex bend at about 10 ft (3 m) of equivalent length and a sharp 180 degree offset at about 40 ft (12 m) - document not identified by the search, probably the [Georgia DCA guide](https://inspectapedia.com/aircond/ducts/Flex_Duct_Installation_Guide_DCA_State_GA.pdf)
- [SE] A 24 inch wide square throat metal elbow without vanes is about 100 ft equivalent, about 20 ft with a curved throat or vanes - [Green Building Advisor](https://greenbuildingadvisor.com/article/using-total-effective-length-in-duct-design)
- [SE] Manual D equivalent lengths are based on 900 fpm, so real fitting loss is lower at low velocity - [Green Building Advisor](https://greenbuildingadvisor.com/article/the-best-velocity-for-moving-air-through-ducts-part-1)

### Inferences
- [CALC] Velocity pressure is 5.4 Pa at 3 m/s, 9.6 Pa at 4 m/s and 15 Pa at 5 m/s. With an **assumed** total loss coefficient of 3 (takeoff, two bends, outlet box), fittings cost about 16 Pa at 3 m/s but 45 Pa at 5 m/s. On runs of 1-10 m fittings usually cost more than straight duct.
- Fittings, filter, grilles and plenums, not the metres, will decide whether a 50 Pa unit is enough.

### Gaps
- Manual D Group 11 values for flex boxes and bends, takeoff coefficients and fan discharge system effect were not found. The coefficient of 3 above is an assumption that needs a designer.

## 4. Does vertical orientation change duct airflow?

### Takeaway
Practically no. A column 12 K colder than the room gives about 0.5 Pa per metre, about 1 Pa for a 2 m riser, against tens of pascals of fan pressure.

### Cited Findings
- [SE] Stack formula: dP = 0.0342 x atmospheric pressure x height x (1/T1 - 1/T2), in kelvin - [Wikipedia](https://en.wikipedia.org/wiki/Stack_effect)
- [SE] Rule of thumb 0.04 Pa per metre per kelvin - [EU ventilation paper VIP 47](https://build-up.ec.europa.eu/system/files/2023-10/VIP_47.pdf). For 12 K this gives 0.48 Pa/m [CALC]. Both sources discuss buildings, not ducts, but the physics is the same.

### Inferences
- [CALC] Supply 14 C, room 26 C: density difference x g = 0.48 Pa/m. Up 2 m costs about 1.0 Pa. Down 1 m helps by about 0.5 Pa. Friction and bends are the same as in a horizontal run.
- In heating the sign reverses, with a larger effect if the supply is hotter: 20 K gives about 0.8 Pa/m by the same rule.
- With the fan off, cold air can drift down through low outlets. Slow and minor, a damper stops it.
- Vertical orientation does matter for the **room** (cold air falls, warm air rises) and for construction: support, insulation continuity and vapour seal through the slab, and a sleeve large enough that insulation is not crushed.

### Gaps
- No source directly tests vertical versus horizontal flex at equal stretch.

## 5. Ducted unit in a small closed masonry room

### Takeaway
Possible both ways. A ducted, insulated return box to the unit is the cleaner solution. Using the room itself as the return plenum works only if the whole room is airtight, clean, and contains nothing else (no gas appliance, no sewer vent, no stored materials).

### Cited Findings
- [SE] Guidance: air seal the closet that holds the air handler and return plenum, avoid open wall cavities, avoid louvered door returns, seal the unit to its platform. Return air should enter only through the grille with the filter - [PNNL](https://basc.pnnl.gov/resource-guides/air-sealing-air-handler-closet), [PNNL retrofit guide](https://basc.pnnl.gov/resource-guides/air-handler-closet-retrofit)
- [SE] Code status is disputed in the US: one Florida interpretation allows closets as return plenums - [BOAF](https://interpretations.boaf.net/view/8624/pdf). An ASHRAE 15.2 interpretation says a closet does not meet the definition of a plenum - [ASHRAE](https://www.ashrae.org/file%20library/technical%20resources/standards%20and%20guidelines/standards%20intepretations/ic-15.2-2024-1.pdf). Neither binds in Israel.
- [SE] If it is a plenum, materials inside must be noncombustible or plenum rated - [NC OSFM](https://www.ncosfm.gov/formal-interpretations/220513-town-clayton-building-inspections-2018-ncmc-60221-materials-within-plenums/open)
- [SE] Service clearance follows the manufacturer. A Toshiba high static ducted manual shows a 600 x 600 mm check port - [Toshiba manual](https://manualmachine.com/toshiba/ravsm2242dte/11452675-installation-manual)
- [SE] Noise: line supply and return with about 2 inch (50 mm) absorptive material, add a lined supply plenum and an elbow in the return - [Trane](https://elibrary.tranetechnologies.com/public/trane-history-b/Literature/Sales/EDU-SLB026-EN_07212020.pdf). First elbow at least 3 fan diameters from the unit - [Trane CSAA](https://www.manualslib.com/manual/1498625/Trane-Csaa.html?page=14)
- [SE] Exposed fibrous liner is restricted by some owners because of fibres and microbial growth, coated liner required - [Univ. of Maryland](https://facilities.umd.edu/sites/default/files/DCFS/2016/01_86_03_0.pdf)
- [SE] Condensate: use the trap supplied with the unit, slope 1/4 inch per foot (about 2%), secondary pan and/or float switch - [ACHR News](https://www.achrnews.com/articles/ten-steps-to-installing-a-high-velocity-hvac-system). Written for high velocity systems in attics.

### Inferences
- [CALC] Return free area at 2 m/s: 0.28 m2 for 2,000 m3/h, 0.44 m2 for 3,200 m3/h. The gross grille must be larger, depending on its free area ratio.
- Room as return: the room is under suction, so it draws air through every gap (door, conduits, pipe sleeves, shaft). Needs plastered and sealed masonry, a gasketed door, sealed penetrations and a trapped floor drain that cannot dry out.
- Bare masonry reflects noise. A lined return path with at least one bend is needed so there is no straight line from fan to grille.
- Room as return also cools the walls and slab around it. With a ducted return the room stays neutral and dust or odour from it does not enter the house.
- Access: the door must pass the complete unit, and filter, fan motor, control box and drain pan must be reachable without breaking masonry.
- The condensate trap must be deeper than the suction at the drain pan (100 Pa is about 10 mm water [CALC]), using the unit manual's own dimension.

### Gaps
- No clearance numbers for a specific 14-18 kW unit. Take from the chosen model's manual.
- No Israeli standard was checked for closet return, refrigerant charge in a small room (R32) or fire separation. **R32 charge versus room volume needs a specific check.**
- No trap depth table found.
