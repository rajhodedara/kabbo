# Kabbo • Yokohama, 1964

## Reconstructed room artwork

[All ten layouts](six-detail/rooms/layouts.jpg) · [Mobile faces](six-detail/rooms/mobile.png) · [Desktop faces](six-detail/rooms/desktop.png)

The 2–6 player rooms use 2160 × 4320 portrait paintings and 3840 × 2400 landscape paintings. The emerald felt, black frame and antique gold trim follow the rail in each painting. Each WebP is 2.6–3.0 MB. The separate portrait strip comes from the six-player mobile painting. The original room files are [archived here](six-detail/rooms/original/).

The recordings, gameplay screenshots and transfer measurements below predate the detail pass.

## The last table · Playable screens

[Hear the revised card effects](sound-preview.mp4) in a six-player game at the original Chromium mix level. Each pass of the deal gets one soft tap. The room is silent between actions.

The first interaction with sound enabled loads one 6,452-byte mono MP3 of card contacts. Muting or hiding the tab stops playback. If Web Audio or the clip is unavailable, play continues silently.

[Watch the rain and harbor lights](window-preview.mp4) during a six-player deal, draw and discard. The glass uses ten short runs matched to the window panes in each painting. Lamp spill, the tower beacon and the reflected harbor lights animate independently. They share the cast’s visibility and reduced-motion handling. The silent recording is for review only.

Each seat has its own breathing rhythm. The eyes stay still during play. The reactions use public actions and changes of turn. Motion stops when the tab is hidden or reduced motion is enabled.

The cast reuses the room paintings. The built-in server allows five minutes of browser caching for the unversioned salon artwork. The first rotation downloads the other orientation. In a six-seat Chromium run with 4× CPU throttling, the 95th percentile of frame callback intervals was 16.7 ms, with a peak of 83.2 ms across idle play, drawing and discarding. These are browser callbacks in emulation. Physical device performance remains unverified.

[Watch a 12-second mobile run](room-preview.mp4) from the interactive home preview through the lobby, opening deal, peek, draw and exchange. This is a silent recording of the production build in Chromium.

[Home](room-home-390.png) · [Lobby](room-lobby.png) · [Results](room-results.png) · [Original concept](last-table-concept.png)

| Players | Portrait | Landscape | Cold mobile transfer through first deal |
| --- | --- | --- | ---: |
| 2 | [Duel](room-2.png) | [Duel](room-2-wide.png) | 268,006 B |
| 3 | [Three seats](room-3.png) | [Three seats](room-3-wide.png) | 269,804 B |
| 4 | [Four seats](room-4.png) | [Four seats](room-4-wide.png) | 269,980 B |
| 5 | [Five seats](room-5.png) | [Five seats](room-5-wide.png) | 270,374 B |
| 6 | [Full table](room-6.png) | [Full table](room-6-wide.png) | 227,890 B |

These captures show bot games. The [King draw](six-390.png) and [crowded transfer](six-burst-320.png) separately use controlled viewer fixtures. The five characters share one continuous curved rail. In narrow layouts the two outer hands flank the piles to preserve touch space. Each seat's portrait follows that player's ID into the sorted standings.

Production Chromium at 390 × 844 loaded 214,699 bytes on the home screen. The table above counts each encoded static response body once, including HTML and sound, from home through the opening deal with no preview taps. It excludes protocol overhead and live messages. Six seats reuse the cached home artwork. Lobby portraits, help and results are loaded as needed. Initial JS and CSS totaled 137.11 kB gzipped. These are emulation results.

### Artwork

The built-in image generator adapted the [original direction](last-table-prompt.md). The mobile edit kept the rainy window, red tower, dark teal felt and five likenesses, moved the outer two people up to a single arc and removed the inward bends in the rail. Smaller groups use separate portrait and wide compositions with one to four opponents. The original wide six-seat illustration remains in use. The square portraits come from the revised painting. The crane panorama and court prints carry through the preview and live cards. Runtime art is compressed WebP under client/public/salon*.

## Earlier motion studies

[Six-player deal and exchange](deal.mp4) · [Two-player draw, exchange and discard](motion.mp4)

These silent clips show real-time browser gameplay. Each deal uses the painted backs in the actual slots. The draw turns edge-on before handing off to the viewer's live face. Temporary moving elements contain only back artwork. Discards move the public pile, and peeks remove the face immediately on dismissal. Animations never delay an action or change a deadline.

The motion update added about 1.2 kB of gzipped JS and CSS. In one Windows Chromium run at 390 × 844 with 4× CPU throttling, the 95th percentile of animation-frame intervals during active motion was 16.8 ms for the deal, peek and exchange and 33.3 ms for the draw. Longest observed intervals reached 100 ms around deal and exchange, and 200 ms on initial table entry. These are main-thread frame callbacks in emulation, not measurements of frames displayed on a phone.

## Earlier previews

[Watch the mobile flow through rematch](story.mp4) · [Home](opening.png) · [Lobby](invitation.png) · [Heads-up](heads-up.png) · [Results](standings.png)

The harbor follows you from the opening screen through every table size and the final standings. Choose **1 bot** for a duel or **5 bots** for the full cast. Portraits belong to the opposing places as seen from your chair. A print is selected by seat and base slot only. A swap changes the card underneath the paper, and the image stays put. Penalties use the crane back. Neither the illustration nor the turn light depends on private information.

[Watch a silent 10-second match excerpt](harbor-play.mp4) · [Phone](harbor-draw-390.png) · [Desktop](harbor-1280.png) · [Before](after-draw-1280.png)

## Delivery

The recorded two-player production run transferred 202 kB of compressed static resources on a cold home load and 241 kB cumulatively through the opening deal. These figures include HTML, scripts, styles, fonts and artwork at 390 × 844 in Chromium on Windows. They exclude headers, API and socket traffic. The review videos and screenshots stay outside the game bundle.

The [room styles](../../client/src/styles/harbor.css) select a smaller background, portrait strip and landscape strip for phones. The landscape atlas maps each of six rows onto four button faces in a line or a square. The two layouts use different crops of the same scene. [The origami mark](../../client/public/flight.svg) is a hand-authored SVG. All bitmap artwork below was created using the built-in imagegen tool and encoded as WebP using FFmpeg. Only WebP derivatives ship with the game.

Production smoke check on Windows using Chromium at 390 × 844 with an empty browser cache. Static payloads including fonts, images and HTML totaled approximately 252 kB with Brotli through the first discard. Excludes headers, room API and socket traffic. The 212 recorded frame intervals across the opening sequence had a 16.8 ms p95 and 33.4 ms maximum. Browser measurements do not establish real device performance. Verify touch accuracy and frame pacing on physical phones, especially narrow landscape screens and crowded penalty hands.

## Image generation prompts

### [Harbor](../../client/public/harbor.webp) and [phone version](../../client/public/harbor-small.webp)

Create a wide landscape 16:9 full bleed background painting for an auteur narrative card game. An empty seat at the secret high stakes card table in a penthouse bar in the port of Yokohama, 1964, late at night. Strong graphic composition, bold hand-painted gouache background art from a mature Japanese animated neo-noir film with visible dry-brush texture, ink silhouettes and atmospheric perspective. Precisely staged. Viewpoint from the player's chair looking over the enormous EMPTY dark midnight petrol blue baize tabletop towards a wraparound picture window. The horizon and far curved leather rim of the table are near the upper THIRD, so the bottom 65 percent of the entire frame is UNBROKEN EMPTY muted deep blue black softly lit velvet table surface receding in perspective, subtle pool of cool reflected light at center, rich deep darks at edges. Table extends off bottom and both sides, NO MARKINGS. Upper THIRD is a gorgeous panoramic nocturnal rainy port city framed by black mullions, glimmering turquoise windows, misty blue industrial cranes, distant ship, a single striking orange-red illuminated lattice radio tower off-center to the RIGHT, broken orange and cyan harbor reflections. In the immediate midground along the far rail, shadow of a curved cognac leather banquette. Two warm glowing low pleated vermilion silk lampshades at the far LEFT and RIGHT over small side tables, amber rim light catching cut crystal and decanter at the margins, dramatic shafts of smoke. Strong restrained shapes and expressive painterly edges. Refined film production art, moody and intimate, no photorealism, no generic vector art. No humans, no playing cards, no chips, no interface, no graphics, no text, no lettering, no logos, no overlay.

### [Cast](../../client/public/cast.webp) and [phone version](../../client/public/cast-small.webp)

A single wide horizontal 3:1 transparent PNG character sprite sheet. EXACTLY FIVE separate illustrated busts side by side in one straight row. Every figure occupies exactly one fifth of the canvas width, same head size, centered in their cell. Clear EMPTY TRANSPARENT GAPS between every character, no overlap. NO BACKGROUND. Each an original, striking, mature character playing cards in a smoky late night 1964 Yokohama gambling bar. Five iconic extremely different silhouettes. Front-facing seated waist-up characters visible from crown to lower chest, each one looks down towards the viewer's cards. NO hands, NO objects below chest, NO table. Dramatic chiaroscuro cinematic hand-painted gouache and ink, angular graphic shadow shapes like a painted 1960s Japanese neo-noir crime film poster, visible dry brushes. Very dark navy blue suits fading to black at the bottom. Exquisite concentrated pools of warm amber light on cheekbones, reflected neon teal rim lighting from behind, rich saturated vermilion accents. Deep black shadows. Crisp highly readable even at thumbnail size. Left to right 1: lean middle-aged Japanese man with slicked black hair, thin pencil mustache, burnt orange shirt, dark brown suit, turned slightly right. 2: elegant adult female jazz singer with voluminous auburn waves piled high, gold hoop earrings, crimson satin evening gown, red lipstick, glancing right. 3: imposing elderly port boss with a broad face, swept-back white hair, sharp white beard, heavy brow, teal double breasted pinstripe suit and black tie, facing straight at us. 4: young adult woman with sharp straight short black bob haircut bangs, pale face, red silk scarf and black turtleneck looking down to the left. 5: mysterious dark skinned man in a broad brimmed tan fedora and white dinner jacket, turned towards left, eyes in dramatic shadow. Stylish realism, no chibi, no outlines around figures, no text, no borders, no vignettes, no collage effects. TRANSPARENT negative space. Do not crop any head or hat.

### [Draw pile](../../client/public/crane.webp)

Portrait 5:7 full bleed beautiful original Japanese midcentury woodblock print for the back of a hanafuda playing card. Flat scanned print edge to edge. An iconic, huge warm ivory Japanese white crane in flight sweeping up diagonally across a large saturated vermilion red-orange setting sun disc on a dark near black midnight indigo sky. The crane's long black legs trail down over very stylised crashing dark teal ocean waves with a few ivory foam accents at the very bottom. Bold simplified graphic shapes, only five flat inks on subtly distressed washi paper. Screen printed vintage Japanese matchbox art, dramatic elegant asymmetric composition. The ivory bird with black wingtips and a tiny red cap is THE subject, seen in side view wings stretched and forming a single big visual shape, absolutely unmistakable at tiny scale. Clean striking silhouette and lots of dark negative space around the sun. A few very thin horizontal wisps of cloud at the edges. No letters or characters, no frame, no border, no typography, no text, no marks, no mockup. Just the flat artwork filling the whole image.

### [Print atlas](../../client/public/prints.webp) and [phone version](../../client/public/prints-small.webp)

Create ONE tall 1:2 poster that is an asset atlas of EXACTLY SIX separate horizontal, full-bleed landscape illustration strips stacked vertically in SIX PERFECTLY EQUAL HEIGHT ROWS. Each strip is a complete independent wide panorama, the same exact height 1/6 of canvas. Edge-to-edge, absolutely NO gutters, white margins, lines between rows, borders, lettering, numbers, text, mockups or words. This is a series of Japanese vintage screenprinted matchbox designs. Iconic beautiful graphic images in the visual language of master Japanese woodblock prints and mid-century Japanese travel posters. Big bold negative space, limited COLOR PALETTE: ink-black indigo, faded teal blue, warm antique ivory paper, occasional vermilion red. No details smaller than a brush stroke. Each scene fills entire horizontal strip. The top FIVE strips are QUIET, LOW CONTRAST night scenes with NO white sky, predominantly muted deep blue-green indigo, small warm accents. The bottom SIXTH design is the HERO, brightest vermilion sky. SIX TOTAL ROWS from top to bottom:

FIRST 0-16.67%: a chunky graphic cream cresting wave curl with frothy foam crashing towards right, black sea on a dark teal night sky and tiny red moon.

SECOND 16.67-33.33%: a sweeping dark plum blossom branch with a sparse few vermilion-red blossoms against blue mist, dark mountains.

THIRD 33.33-50%: iconic solitary triangular Mount Fuji peak with ivory snow cap against dark indigo sky over blue mountain ranges and long slender cream clouds, small vermilion sun off to one side.

FOURTH 50-66.67%: Black silhouette Japanese pagoda temple in a foggy blue pine forest, small amber windows, nocturnal teal sky.

FIFTH 66.67-83.33%: Beautiful big vintage sailboat with muted ochre sails at night on a dark teal ocean, deep navy sky, minimal clouds.

SIXTH 83.33-100%: A gorgeous giant white Japanese crane flying in side view, sweeping white wings with black wingtips stretched across a brilliant vivid scarlet sunset sky above near black silhouetted mountains. All SIX illustrations must be clearly separate and equal height, backgrounds extending to all edges.
