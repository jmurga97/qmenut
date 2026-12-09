# Motor de temas por capas

Estado: implementado en `claude/theme-engine-v2-9f2777`. Pendiente: despliegue (primero development, producción la hace el usuario).

## Problema

La carta pública tiene **una sola estructura**: todas las plantillas usan los mismos componentes Lit en el mismo orden y solo cambian ~85 tokens `--qm-*` escritos a mano por plantilla (solo 4 iguales entre plantillas). La única diferencia estructural real era "cabecera con foto o no" (`photoMode` comprobado en ~6 sitios de `apps/web`), más trucos de tokens (`display:none`, `order`, `flex-direction`) que fingían estructura. Escalar a decenas de plantillas así exige código y despliegue por plantilla, no se puede revisar y no aporta diferenciación real.

## Las tres capas

| Capa          | Qué es                                                                  | Dónde vive                               |
| ------------- | ----------------------------------------------------------------------- | ---------------------------------------- |
| **Variantes** | Estructura por zona de la página. Código: atributos y componentes.      | `presets.ts` (valores), componentes, web |
| **Knobs**     | ~14 decisiones de diseño de alto nivel. Funciones derivan los tokens.   | `apply-theme.ts` (derivación)            |
| **Preset**    | Datos: un nombre + valores de knobs + variantes + fuentes (~12 líneas). | `presets.ts`                             |

Config del tenant = `{template (id de preset), colores, eslogan, fotos, fuentes, knobs?, variants?}`. El preset es el punto de partida; el dueño puede cambiar cualquier knob o variante, así que las combinaciones son prácticamente ilimitadas sin escribir código.

## Knobs (valores permitidos)

| Knob        | Valores                                                       | Deriva                                                                                |
| ----------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `density`   | `compact` · `regular` · `airy`                                | márgenes del shell, huecos entre secciones/listas, padding de filas, modal y tarjetas |
| `corners`   | `square` · `crisp` · `soft` · `round`                         | todos los radios (filas, fotos, tarjetas, hoja, chips, logo, botón cerrar)            |
| `elevation` | `flat` · `soft` · `raised`                                    | sombras de filas, superficies y tarjetas; borde de tarjetas cuando no hay sombra      |
| `rules`     | `hairline` · `thin` · `medium` · `heavy`                      | grosor de filetes (1/1/2/3 px); `hairline` los pinta en gris                          |
| `paper`     | `bright` · `ivory` · `linen` · `parchment` · `kraft` · `mist` | color del papel y mezclas de tono (fondo, tinta, filetes, tinte, texto secundario)    |
| `color`     | `muted` · `soft` · `rich` · `vivid`                           | tope de croma OKLCH de los colores de marca (0.055 / 0.09 / 0.13 / sin tope)          |
| `typeSize`  | `small` · `regular` · `large` · `xl`                          | tamaños de nombre del local, platos, precios, destacado y título del modal            |
| `caps`      | `none` · `labels` · `spaced` · `all`                          | mayúsculas y tracking de etiquetas; `all` también nombres de platos                   |
| `weight`    | `light` · `regular` · `bold` · `heavy`                        | peso de nombres de plato y precios                                                    |
| `photoSize` | `regular` · `large`                                           | miniaturas, foto del destacado y altura de la cabecera con foto                       |
| `badges`    | `outline` · `solid` · `soft`                                  | insignias y etiquetas de plato                                                        |
| `highlight` | `ink` · `primary` · `secondary` · `tint`                      | estado activo de categorías, botón cerrar, subtítulos de sección                      |
| `bars`      | `none` · `primary` · `secondary`                              | barras de acento (raíl de sección, tapa del destacado y de la foto del modal)         |
| `numbers`   | `on` · `off`                                                  | numerales de sección ("01")                                                           |

Las fuentes (`headingFont`, `bodyFont`) siguen siendo elecciones aparte. Las métricas que dependen de la fuente (peso del título, escala de texto, interlineado y tracking del título del modal) viven en el catálogo de fuentes, no en la plantilla: así cambiar de fuente da un resultado coherente.

## Zonas y variantes

| Zona         | Variantes                                                     | Cómo se implementa                                                         |
| ------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `header`     | `title` · `hero`                                              | la web elige el componente (`qm-page-header` / `qm-hero-header`)           |
| `categories` | `text` · `chips`                                              | tokens de `qm-category-chip`                                               |
| `sections`   | `plain` · `underline` · `boxed` · `band`                      | tokens de `qm-section-header` y `qm-heading` secundario                    |
| `featured`   | `stack` · `side` · `minimal`                                  | atributo `layout` de `qm-featured` (sustituye `--qm-featured-dir/order`)   |
| `dishes`     | `lines` · `plain` · `cards` · `grid`                          | tokens de fila; `grid` = atributo `layout` en `qm-menu-list`/`qm-dish-row` |
| `nav`        | `bar` · `text` · `floating` · `solid` (+`signal` solo QMenut) | tokens de `qm-nav-bar`/`qm-tab`                                            |
| `modal`      | `framed` · `bleed` · `tab`                                    | tokens de `qm-dish-modal` (inset y proporción de foto, pestaña)            |

`resolveQmDesign(theme)` devuelve el **descriptor resuelto** (knobs + variantes + fuentes). Toda la web lo usa: cabecera, esqueleto, destacado, `sizes` de imágenes y preload del LCP. No queda ninguna comprobación de `photoMode`.

## Presets como datos

```ts
cafe: {
  label: "Cafetería",
  fonts: { heading: "quicksand", body: "nunito-sans" },
  knobs: { density: "regular", corners: "round", elevation: "soft", rules: "thin", paper: "linen",
           color: "soft", typeSize: "regular", caps: "none", weight: "bold", photoSize: "regular",
           badges: "soft", highlight: "tint", bars: "none", numbers: "off" },
  variants: { header: "hero", categories: "chips", sections: "underline", featured: "stack",
              dishes: "plain", nav: "floating", modal: "tab" },
},
```

Presets: los 5 heredados (`fine`, `her`, `fast`, `cafe`, `tapas`), `qmenut` (plan Basic, colores fijos, nunca editable) y 3 nuevos que solo existen como datos (`bistro`, `mercado`, `nordico`).

## Forma en KV

```ts
{ template, primary, secondary, tagline?, showMenuPhotos, showDishPhoto, headingFont?, bodyFont?,
  knobs?: Partial<Knobs>, variants?: Partial<Variants>, plan? }
```

- Se mantiene la clave `template`: su valor es ahora un id de preset. Los 5 nombres heredados **son** presets, así que la forma guardada hoy (`{template, primary, secondary, tagline, showMenuPhotos, showDishPhoto, headingFont, bodyFont, plan}`) resuelve igual para siempre, sin migrar KV de producción. Las entradas antiguas con el preset completo guardado también: se ignoran los campos que no son elecciones.
- `knobs` y `variants` guardan **solo las diferencias** con el preset (`resolveTenantThemeConfig` descarta claves iguales al preset o inválidas). Así afinar un preset sigue llegando a todos los tenants que no lo tocaron.
- La API sigue siendo el único escritor de `TENANT_THEME`. `qmenut-ops` no cambia: escribe la forma heredada, que sigue siendo válida.

## Admin

Una sola página, de arriba abajo:

1. **Plantilla**: galería de tarjetas visuales (papel, esquinas, barra de acento y tipografía con los colores del tenant). Cambiar de plantilla descarta los ajustes.
2. **Colores** (2) y **eslogan**.
3. **Personalizar** (plegado por defecto): knobs como controles segmentados, una fila de selectores por zona, fuentes y las dos casillas de fotos, más "Restablecer plantilla".

La vista previa en iframe usa el mismo protocolo `postMessage`, ahora con `knobs`/`variants` en el payload.

## Qué se borra

- Las tablas de ~85 tokens por plantilla de `presets.ts` (≈850 líneas → datos de ~12 líneas por preset).
- `photoMode`, `PHOTO_GROUPS` y las 6 comprobaciones `photoMode === "hero"` de la web.
- Los tokens que fingían estructura: `--qm-featured-dir`, `--qm-featured-img-order`, `--qm-featured-iw`, `--qm-divider` (muerto: `--qm-row-border` siempre está definido).
- El caso especial `template === "her"` para el LCP (ahora se deriva de `featured`).

## Despliegue

1. `bun run deploy --development`. Los tenants de desarrollo (los 5 `*.qmenut.app` de plantilla y los de `qmenut-ops` en `*.dev.qmenut.app`) toman el motor nuevo sin tocar KV.
2. Revisar en development: las cartas de `qmenut-ops/tenants/*` y el editor de admin (cambiar preset, knobs, variantes, guardar).
3. Producción (solo el usuario): `bun run deploy --production`. No hay migración de KV ni de D1.

## Paridad de producción

Tenants: `nisiacafeteria.com` (`cafe`, #8FA9BA / #102A43) y `thehotdoggys.com` (`fast`, #FECF02 / #000101). Criterios:

1. **Tokens**: `buildQmThemeVars` produce exactamente los mismos valores que antes para sus elecciones guardadas, salvo los tokens borrados de la lista anterior.
2. **Visual**: menú, modal de plato y `/destacados` a 390 px renderizados en local antes y después; cualquier diferencia visible se explica.
3. Las tablas de knobs se eligieron para que `cafe` y `fast` reproduzcan sus tokens exactos; las otras plantillas (solo tenants de desarrollo) pueden cambiar ligeramente y se documentan.

## Verificación

- `bun run check`, `lint`, `lint:fixtures`, `test`, `build`.
- Comprobación de derivación en `packages/ui` sobre todos los presets y combinaciones aleatorias de knobs: contraste AA de los pares de texto, suelo de 10 px y objetivos táctiles de 44 px.
- E2E de temas (`e2e/tests/web/templates.spec.ts`) y recorrido del editor en el navegador.
