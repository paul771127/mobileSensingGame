// In altar.json order. Pose, contact ms, lean degrees, palette, stage layers,
// timbre sequence and original 32-unit crest. Upper/lower paths split by /.
const score = `
環月留鋒 sweep 270 -14 jade halo close edge cut.chime M26 20A12 12 0 1 1 12 5Q6 24 26 20Z/M16 15L28 4L24 15Z
滿月回身 turn 100 12 moon rear orbit wind.cut M5 17A11 11 0 1 1 11 26M2 11L5 18L11 14/M13 16A4 4 0 1 1 21 16A4 4 0 1 1 13 16
潮線 thrust 210 9 tide line split foam rush.cut M4 23Q10 16 16 22T28 21M4 27Q10 21 16 26/M12 15L17 4L20 14M16 8V24
觀瀾 focus 120 -8 jade eye wave chime.rush M3 15Q16 2 29 15Q16 28 3 15ZM6 25Q12 21 19 25T27 24/M16 11L19 15L16 19L13 15Z
影返 turn 230 -18 dusk ghost return slash hush.cut.echo M4 24L12 7L16 16L11 25ZM18 22L24 9L28 22Z/M8 28H24L20 25
錯身 lean 90 22 dusk rear scars cut.hiss M4 26L14 6L12 20ZM17 26L27 6L25 20Z/M5 11L27 19
挑刃 lift 160 -12 sky rise sparks cut.wind M5 26Q19 18 19 4L26 10Q22 24 5 26Z/M7 17L11 11L15 15
藏鋒 brace 500 8 gold shield riposte metal.cut M6 7L16 4L26 7V16Q25 24 16 28Q7 24 6 16Z/M10 17L22 11L17 20
斷鞘 draw 350 -23 sun fracture slash comets crack.cut.boom M5 27L12 15L16 19ZM18 13L28 4L23 16ZM6 8L11 11M21 22L25 27/M16 5L13 14L20 17L15 26
劍心 focus 80 6 rose heart glint bell.cut M16 27L5 15Q2 3 16 10Q30 3 27 15Z/M16 4V21M12 16H20
墜星釘 slam 390 -9 sun nail pull crater drop.stone.boom M8 8L13 4L26 11L22 18Z M10 23L15 13/M3 24L10 26L16 23L21 26L28 22
重力井 sink 130 12 dusk sink dust bass.hush M4 10Q16 3 28 10Q16 17 4 10ZM6 16Q16 23 26 16M10 22Q16 27 22 22/M16 13V29
一線崩山 slam 800 18 ember line ridge quake bass.stone.crack M3 25L12 9L16 16L22 8L29 25Z/M17 3L13 17H19L15 29
裂紋 strike 90 -13 amber fracture shards crack.stone M6 10L16 4L26 10V22L16 28L6 22Z/M18 5L12 15L19 17L13 26
翻爐 lift 360 -17 ember wave flame blast rush.fire M6 18Q7 28 17 27Q26 26 26 18ZM4 18H28/M11 15Q6 10 17 3Q15 11 21 9L22 15
紅鐵 brace 100 8 ember shield coals metal.fire M5 7H27L23 14H18V21H24V25H8V21H14V14H9Z/M12 5L15 12L20 4
架樑 guard 280 11 jade wall pillars stone.metal M4 6H28V11H4ZM8 11V27H12V11M20 11V27H24V11/M13 16H19
破陣鼓 pound 300 -12 gold pulse beats sparks drum.drum.bell M6 13Q16 18 26 13V24Q16 29 6 24ZM6 13Q16 8 26 13/M8 4L15 12M24 4L17 12
天秤 toss 460 21 moon throw crater stars wind.drop.stone M16 4V26M6 9H26M10 27H22/M6 9L2 18H11ZM26 9L21 18H30Z
鉛靴 sink 100 -6 iron foot quake stone.drum M9 4H19V16L27 20V25H6V18ZM6 28H26/M10 10H17M9 14H17
天幕 cast 270 -12 moon rain stars hiss.bell M5 12L14 4M8 19L22 5M18 22L28 12/M14 15L16 20L21 22L16 24L14 29L12 24L7 22L12 20Z
星屑接力 reach 90 17 jade chain stars chime.zap M6 9L15 23L26 8/M3 8L6 4L9 8L6 12ZM12 24L15 20L18 24L15 28ZM23 8L26 4L29 8L26 12Z
零等星 thrust 440 4 dusk lance comets charge.zap.boom M4 27L19 9L25 14ZM6 18L13 10/M23 2L25 7L30 9L25 11L23 16L21 11L16 9L21 7Z
定軌 spin 100 -9 sky orbit bolts ping.bell M11 16A5 5 0 1 0 21 16A5 5 0 1 0 11 16/M5 26C-1 18 23 1 27 6S10 32 5 26Z
霧中燈 lift 290 8 jade mist beacon air.chime M10 11H22L24 22H8ZM8 11L16 4L24 11M16 22V28/M4 16H10M21 19H28M16 14V18
殘光 lean 110 -15 rose mines burst ping.zap M7 16L16 4L25 16L16 24ZM7 22L16 28L25 22/M12 15H20M16 11V19
換位星 sidestep 170 22 dusk ghost comet return blink.bell M5 10H23L18 5M27 22H9L14 27/M12 16L16 12L20 16L16 20Z
星鏡 guard 240 -6 sky mirror reflect glass.ping M16 4L25 11L21 24L12 28L6 19L9 8Z/M11 18L18 10M15 21L20 15M24 5L28 8
暗日 sink 510 10 void eclipse pull blast bass.hush.boom M9 16A7 7 0 1 0 23 16A7 7 0 1 0 9 16/M16 2V6M16 26V30M2 16H6M26 16H30M6 6L9 9M23 23L26 26M6 26L9 23M23 9L26 6
夜讀 focus 130 -6 moon pages lance bell.wind M4 9Q11 8 16 13Q21 8 28 9V24Q21 23 16 27Q11 23 4 24ZM16 13V27/M18 3L13 5L17 9L21 6
貫日旗 toss 310 -9 sun lance flag cut.metal M9 28L15 4L27 8L23 13L25 18L13 14ZM5 24L16 27/M17 9L21 11
槍尖霜 thrust 90 7 sky lance frost ping.glass M7 26L18 15L16 10L28 4L22 16L18 15M7 19L13 25/M6 5V13M2 9H10
斜撥 sweep 250 18 jade sweep pull wind.metal M4 24Q19 25 27 7L26 18L17 25Z/M6 9L14 15M8 16L14 15L13 9
列陣 brace 120 -7 gold twins line drum.metal M7 26V10L4 14H10L7 10M25 26V10L22 14H28L25 10/M16 28V4L12 11H20L16 4
孤城 pound 350 -6 iron fort flag stone.drum M5 26V10H10V15H14V10H18V15H22V10H27V26ZM13 26V21H19V26/M16 11V3L23 6L16 8
貼身短槍 strike 80 12 ember jab sparks metal.drum M5 26L21 10M9 17L15 23M16 10L26 5L22 15Z/M5 9H11M8 6V12
救陣 lunge 190 13 jade road shield rush.chime M4 15H12M4 20H14M6 10H12M15 6L23 4L29 8L26 21L21 26L15 20Z/M18 14H26M22 10V18
攔馬 guard 260 -10 amber wall spikes metal.stone M6 28L22 6L26 4L25 9L6 28M7 6L26 26/M4 17H28
破軍長驅 lunge 370 20 sun road lance rear rush.cut.metal M3 19H15L13 26L29 13L18 15L20 7ZM4 10H10M4 24H9/M20 20L26 20L23 25
迴馬 turn 100 -22 dusk rear jab wind.ping M25 23Q28 8 15 9H7M11 4L4 9L11 15/M9 25L23 12M6 19L13 26
暗縫 draw 240 16 rose stitch scars hiss.cut M6 4L26 26M25 5L5 25/M9 6V13H16M16 19H23V26
對月 cross 80 -16 moon cross edge cut.echo M12 5Q0 16 12 27Q6 16 12 5ZM20 5Q32 16 20 27Q26 16 20 5Z/M16 11L18 16L16 21L14 16Z
蝶群 spin 270 -12 rose swarm orbit air.bell M16 15C1 -7 0 21 12 18C2 27 14 30 16 19C18 30 30 27 20 18C32 21 31 -7 16 15Z/M13 5L16 13L19 5
亂花 turn 100 22 rose bloom scars cut.chime M16 12Q8 1 17 4Q23 6 19 13Q30 6 28 17Q27 22 20 19Q24 31 15 27Q11 25 13 19Q2 25 4 14Q6 9 16 12Z/M13 16H19
燕歸巢 toss 220 9 sky boomerang cross wind.cut.echo M3 7L16 14L29 7L20 18L24 26L16 21L8 26L12 18Z/M16 14V20
拾羽 reach 100 -8 jade fan feathers ping.air M6 27L24 6M10 21Q7 5 27 4L24 13L17 14L20 17Q17 23 10 21Z/M7 13L12 17
換背 sidestep 160 -22 dusk ghost rear scars blink.cut M15 5L22 12L15 18L8 12ZM6 26Q16 19 26 26/M3 17Q14 29 28 11L23 12
煙步 lean 140 19 iron mist foot hush.wind M7 22Q2 22 4 16Q6 12 11 14Q10 4 18 6Q24 7 23 13Q31 12 28 21H13/M6 26H17M20 26H24
血契雙月 flurry 180 14 blood cross barrage bloom cut.cut.cut M16 3Q10 12 11 15Q16 23 21 15Q22 12 16 3ZM4 11Q4 24 16 28Q28 24 28 11/M7 25L25 17M7 17L25 25
藏針 draw 80 -10 iron needles glint hiss.ping M4 25L20 4L17 14ZM11 28L27 7L24 17Z/M6 6H12M9 3V9
同心結 reach 300 7 rose link shield bell.chime M16 10C1 -2 0 25 16 17C32 25 31 -2 16 10ZM16 10V27/M12 24L16 29L20 24
餘音壁 brace 120 -10 jade dome pulse bell.air M4 24Q4 5 16 5Q28 5 28 24ZM8 24Q8 11 16 11Q24 11 24 24/M16 15V22
雷鳴三疊 pound 340 12 dusk beats thunder drum.zap.zap M5 10L13 6M5 16L13 12M5 22L13 18/M23 3L14 17H20L17 29L28 13H21Z
休止符 focus 130 -6 moon glint pulse chime.bell M8 5H13V20H8ZM19 5H24V20H19Z/M6 23Q16 30 26 23
招魂幡 lift 390 14 dusk flag pull wisps hush.bell M9 27V4M5 7H27M13 7V24L19 20L25 24V7/M19 10L16 14L19 17L22 14Z
百鬼聽令 cast 120 -9 void wisps chains bell.hush M5 5L11 10H21L27 5V17Q27 24 16 28Q5 24 5 17Z/M9 15L13 17M23 15L19 17M13 22H19
息聲 sweep 210 11 jade wipe foam wind.hush M5 13H10L17 6V26L10 19H5Z/M21 12L28 20M21 20L28 12
定拍 tap 260 -8 amber beats link drum.ping M9 22V8L24 5V19M9 12L24 9/M9 22A3 3 0 1 0 8 26ZM24 19A3 3 0 1 0 23 23Z
喪鐘 slam 560 18 blood bell eclipse quake bass.bell.boom M5 23Q9 18 9 12A7 7 0 1 1 23 12Q23 18 27 23ZM13 26Q16 30 19 26/M17 7L13 14H18L15 21
守夜 guard 90 7 moon fort beacon bell.glass M20 4Q2 8 8 21Q15 32 28 21Q11 23 20 4Z/M22 8V16M18 12H26
壁虎摔 toss 320 -20 amber throw wall quake rush.stone M25 4V28M4 12H19L14 7M19 12L14 17/M6 26L19 21L17 26
震牆 pound 110 9 iron wall split drum.stone M6 4H26V27H6ZM6 11H26M6 19H26/M17 4L12 14L20 17L14 28
無隙 strike 180 15 blood jab implode drum.bass M5 11L12 6L19 10L20 19L12 25L5 20Z/M23 7V24M27 11V20
聽勁 focus 100 -7 jade eye beats bell.drum M7 12C7 1 25 1 25 13Q25 17 19 20Q17 29 10 26/M12 12Q15 6 19 12L14 18
透骨勁 thrust 260 13 sky jab lance drum.rush M4 14H20V8L29 16L20 24V18H4/M10 6V11M10 21V26M15 7V11M15 21V25
借山 reach 100 -12 amber ridge rear stone.echo M4 21L11 10L16 17L20 8L28 21ZM7 26H25/M14 4L18 7L13 9
氣沉丹田 sink 320 5 jade sink dome bass.chime M16 4V15M10 10L16 16L22 10M6 17Q16 30 26 17/M10 27H22
擒拿 draw 220 -18 iron chains pull jab metal.drum M5 17V9L9 7V14V5H14V12V4H19V13V6H24V18L19 26H11Z/M26 13L18 17L16 21
開八門 flurry 160 21 sun barrage spikes pulse drum.drum.boom M6 26V6H26V26M11 26V11H21V26/M16 14L13 21H19L16 28
戰意 brace 90 -14 ember flame foot fire.drum M16 3C23 16 29 12 25 22Q17 33 7 23Q4 18 9 12L12 17Z/M16 15L13 23H19Z
颱風圈 spin 290 -17 tide cyclone orbit air.rush M6 22C-1 7 25 0 23 13C22 20 11 17 15 12M26 10C33 25 7 32 9 19/M13 22L17 20
無風帶 brace 100 6 jade dome wipe hush.air M4 10H19Q27 10 23 5M4 16H25M4 22H19Q27 22 23 27/M11 5V27
一線天 draw 310 19 sky line lance edge wind.cut M5 8L12 13L6 25M27 8L20 13L26 25/M14 28L18 4
破空聲 turn 100 -16 moon return slash echo.cut M6 26Q16 13 26 6L18 20ZM4 20L12 11/M21 26L27 20
對流門 cross 380 8 tide doors split air.boom M5 6V26M27 6V26M9 11L14 16L9 21M23 11L18 16L23 21/M16 5V10M16 22V27
背風翼 lean 110 -22 moon rear feathers wind.ping M16 26L4 14V6L16 13L28 6V14Z/M5 12L16 19L27 12M16 14V25
順風路 reach 200 9 jade road feathers air.chime M4 27L11 6M28 27L21 6/M12 19L16 14L20 19M12 12L16 7L20 12
捲雲 toss 310 15 sky pull comet hush.rush M5 21Q2 12 10 13Q13 1 22 11Q29 11 27 20H12Q6 30 23 26/M9 17H18L16 14
暴風借命 cast 490 -21 void cyclone pull thunder rush.zap.bass M4 7Q16 2 28 7Q25 13 7 12M25 14Q19 19 9 17M21 20Q17 24 12 22/M17 25L14 29
輕羽 sidestep 90 17 jade foot feathers wind.bell M8 27Q4 9 26 4L24 12L17 14L22 16L17 21L10 22ZM6 28L17 15/M4 9H9
釘線 thrust 240 9 iron line chains ping.metal M5 26L24 7M18 6L27 4L25 13M4 18L14 28/M8 10Q3 3 14 7L26 20Q27 28 19 23
逐節 tap 80 -13 jade lance glint ping.echo M4 26L26 4L24 11M26 4L19 6/M8 15L17 24M13 10L22 19
扇骨雷 toss 260 -14 amber fan mines hiss.boom M16 27L4 13Q16 0 28 13ZM16 27V7M16 27L10 10M16 27L22 10/M12 24H20
近射機簧 lean 90 17 iron twins bolts metal.ping M6 22L11 17L7 13L12 8M24 22L19 17L23 13L18 8/M15 27V4L11 9M15 4L19 9
燎原線 sweep 290 21 ember wall flame fire.rush M4 25H28M7 21Q3 15 10 10L13 15L17 4L21 14L25 11L26 21/M12 21H20
火種跳躍 reach 100 -12 sun chain coals ping.fire M4 20Q8 3 16 18Q23 5 28 18/M4 20L7 25H2ZM16 18L19 24H13ZM27 18L30 24H24Z
絆腳索 sink 260 8 amber net foot metal.hiss M5 9L23 27M9 5L27 23M4 16L16 28M16 4L28 16/M5 23L23 5M9 27L27 9
煙幕彈 sidestep 190 -21 iron throw mist drop.hush M7 21A7 7 0 1 0 21 21A7 7 0 1 0 7 21M12 14V10H17V14/M15 10Q14 2 24 6L27 4
過載弩匣 flurry 140 12 ember bolts barrage coals ping.ping.metal M4 22L11 9H16L9 22ZM13 22L20 9H25L18 22Z/M7 26H23M23 21L28 12
精準機芯 focus 90 -5 gold eye spikes metal.bell M6 16A10 10 0 1 0 26 16A10 10 0 1 0 6 16/M16 3V12M16 20V29M3 16H12M20 16H29
照返 guard 170 -12 gold mirror reflect riposte glass.metal M5 6H19V20L12 27L5 20ZM9 15L15 9/M22 20Q31 14 23 7L23 13M23 7H29
回敬 strike 90 16 sun shield jab metal.boom M6 6H25L23 20L16 27L8 20Z/M16 21V10L11 15M16 10L21 15
鐵壁行軍 brace 320 7 iron wall road stone.metal M4 7H28V24H4ZM12 7V24M20 7V24/M7 14H9M15 14H17M23 14H25
共守 reach 130 -9 jade twins shield bell.metal M3 8H16V19L10 25L3 19ZM16 8H29V19L22 25L16 19Z/M9 12V18M22 12V18
黑日墜 toss 310 -17 void eclipse sink crater drop.bass M5 15A11 11 0 0 1 27 15L16 28ZM10 13A6 6 0 1 0 22 13A6 6 0 1 0 10 13/M16 12V23
月食殘輪 turn 100 18 moon orbit rear edge cut.glass M17 4A12 12 0 1 0 28 19Q12 25 17 4Z/M21 7L27 13L21 16Z
開道 lunge 220 9 sky shield sweep road rush.stone M4 10H12M4 16H12M4 22H12M16 4L27 16L16 28Z/M19 12V20
守望 lift 310 -12 jade rise dome bell.rush M4 20Q16 4 28 20Q16 30 4 20ZM16 4V8M6 7L9 10M26 7L23 10/M13 19A3 3 0 1 0 19 19A3 3 0 1 0 13 19
城門斷後 pound 410 15 amber fort doors quake stone.bass.metal M4 26V8H9V4H14V8H18V4H23V8H28V26ZM11 26V15H21V26/M16 16V27
護主 guard 80 -7 rose heart shield chime.glass M5 6Q16 9 16 4Q18 9 27 6V18L16 28L5 18Z/M16 20L10 14Q10 9 16 13Q22 9 22 14Z
雙劑瓶 toss 280 16 tide twins burst glass.boom M6 5H13M8 5V13L3 24H18L11 13V5M19 7H25M20 7V15L17 18M24 7V15L29 24H21/M6 19H15M21 19H26
連鎖反應 tap 100 -9 amber chain burst ping.crack M5 10L13 21L25 12M3 7H9V13H3ZM10 19H16V25H10Z/M25 5V18M19 11H31
油路 sweep 270 -16 ember road coals hiss.fire M16 3Q4 16 16 19Q28 16 16 3ZM5 27L10 19M27 27L22 19/M12 24H20
餘燼培養 cast 110 12 sun bloom flame fire.chime M16 28V13Q4 15 5 7Q17 7 16 15Q18 4 27 5Q28 16 16 15/M7 25L9 19L13 24M20 25L23 18L26 25
逆蒸餾 draw 400 -9 dusk pull throw blast glass.hush.boom M10 4H22M13 4V11L5 25H27L19 11V4/M16 22V13L12 17M16 13L20 17
沸點 lift 120 8 rose burst pull foam glass.fire M5 19Q6 28 16 28Q26 28 27 19ZM8 12A3 3 0 1 0 14 12A3 3 0 1 0 8 12/M19 7A3 3 0 1 0 25 7A3 3 0 1 0 19 7M21 13V16
凝膠瓶 toss 230 -15 jade throw mist net glass.drop M10 5H22V10H10ZM12 10L6 18Q2 28 16 27Q30 28 26 18L20 10/M8 19Q12 15 17 20L25 18
冷凝劑 sink 300 9 sky frost dome glass.air M5 10L16 4L27 10V22L16 28L5 22Z/M16 8V24M9 12L23 20M9 20L23 12
禁藥紅蓮 slam 480 22 blood bloom flame blast fire.glass.boom M16 26Q3 27 3 12L11 17L16 4L21 17L29 12Q29 27 16 26Z/M16 15V21M16 23V24
回收術 reach 90 -12 amber pull mines metal.drop M4 18L12 5L17 12L10 11M19 6L28 21H20L24 16M20 26H5L8 20/M14 18L16 15L18 18L16 21Z
懸月 toss 280 -11 moon wheel orbit wind.glass M4 16A12 12 0 0 0 28 16Q15 26 4 16ZM16 4V15/M11 10L16 15L21 10
長弦 sweep 90 12 sky line fan cut.ping M7 5Q27 16 7 27ZM7 5L20 16L7 27/M5 16H28L24 12M28 16L24 20
逆潮 draw 190 -17 tide return wheel rush.echo M4 15L15 5V12Q27 10 27 25Q20 17 15 20V26Z/M20 5L25 8
牽月線 reach 100 9 jade stitch line glass.hiss M4 8Q12 13 8 20Q18 18 17 6M17 6L4 8M25 18L29 22L25 26L21 22Z/M10 16L23 21
雙環 spin 320 15 gold orbit twins cut.bell M3 16A8 8 0 1 0 19 16A8 8 0 1 0 3 16ZM13 16A8 8 0 1 0 29 16A8 8 0 1 0 13 16/M16 4V8M16 24V28
接刃步 lean 100 -19 rose foot edge wind.metal M7 6L24 16L7 26Q17 16 7 6ZM5 11L9 16L5 21/M21 9L28 16L21 23
借弧 sidestep 200 22 dusk ghost sweep cut.blink M5 25Q6 7 26 5Q15 10 13 24ZM17 25L26 17/M21 26L28 20
月蝕錨 pound 290 -12 void nail bolts metal.zap M13 7A3 3 0 1 0 19 7A3 3 0 1 0 13 7M16 10V27M8 13H24/M4 18Q16 35 28 18L23 20M4 18L9 20
碎月千輪 flurry 330 18 sun wheel fracture comets glass.cut.boom M16 3L20 11L29 10L23 18L27 27L16 23L5 27L9 18L3 10L12 11Z/M12 16L16 12L20 16L16 20Z
圓滿 focus 110 5 moon close heart chime.echo M4 16A12 12 0 1 0 28 16A12 12 0 1 0 4 16/M9 16L14 21L23 11
`
  .trim()
  .split('\n')
export const scores = score.map((line, id) => {
  const [name, pose, ms, lean, palette, ...rest] = line.slice(0, line.indexOf(' M')).split(' ')
  const path = line.slice(line.indexOf(' M') + 1),
    sounds = rest.pop().split('.')
  return {
    id,
    job: Math.floor(id / 10),
    index: id % 10,
    name,
    pose,
    hit: Math.max([1, 3, 5, 9].includes(id % 10) ? 0.12 : 0.24, Number(ms) / 1000),
    lean: (Number(lean) * Math.PI) / 180,
    palette,
    layers: rest,
    sounds,
    path,
  }
})
export const ink = {
  jade: 0x52efaa,
  moon: 0xa4caff,
  tide: 0x18dfef,
  dusk: 0xb68bff,
  sky: 0x60bbff,
  gold: 0xffdc78,
  sun: 0xff9b22,
  rose: 0xff8dc8,
  ember: 0xff5225,
  amber: 0xffb054,
  iron: 0x93bacc,
  void: 0x895aff,
  blood: 0xf32a58,
}
export function icon(s) {
  const [outer, inner] = s.path.split('/'),
    c = '#' + ink[s.palette].toString(16)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 38 38" role="img" aria-label="${s.name}"><defs><radialGradient id="g" cy=".15" r=".95"><stop stop-color="${c}" stop-opacity=".42"/><stop offset="1" stop-color="#121621"/></radialGradient></defs><rect x="-2" y="-2" width="36" height="36" rx="10" fill="#0a101c"/><rect x="-2" y="-2" width="36" height="36" rx="10" fill="url(#g)" stroke="${c}"/><g stroke-linejoin="round" stroke-linecap="round" stroke-width="2.15"><path stroke="#fff7dc" fill="${c}" fill-opacity=".22" d="${outer}"/><path stroke="${c}" fill="none" d="${inner}"/></g></svg>`
}
export function timing(s) {
  const linger =
    {
      0: 2,
      2: 0.6,
      4: 2,
      10: 1,
      18: 0.63,
      28: 0.53,
      40: 0.54,
      48: 0.58,
      52: 0.73,
      57: 0.5,
      62: 0.5,
      68: 0.62,
      74: 1,
      88: 1,
      94: 2,
      98: 3,
      108: 0.54,
      118: 0.62,
    }[s.id] || 0
  const release = s.hit + linger
  return {
    hit: s.hit,
    release,
    end: Math.max(release + 0.93, s.hit + (s.pose === 'flurry' ? 1.28 : 0)),
    poseEnd: s.hit + (s.pose === 'flurry' ? 1.15 : s.pose === 'slam' ? 0.8 : 0.58),
  }
}
