"""Built-in exercise catalog (Spanish names) and the map from old Hevy names to it.

Each exercise has a stable id (never rename an id: sessions and routines point to it).
Users can add their own exercises on top (table exercises_custom).

kind decides which fields a set uses:
  weight_reps  weight (kg) + reps        press de banca, curl...
  reps         reps only (bodyweight)    flexiones, dominadas
  duration     seconds                   plancha
  cardio       seconds + distance (km)   cinta, bici
"""

KINDS = ("weight_reps", "reps", "duration", "cardio")

MUSCLES = ("pecho", "espalda", "hombros", "bíceps", "tríceps", "antebrazo", "cuádriceps",
           "femoral", "glúteos", "gemelos", "abdomen", "lumbar", "cuerpo completo", "cardio")

EQUIPMENT = ("barra", "mancuerna", "polea", "máquina", "multipower", "peso corporal",
             "kettlebell", "banda", "cardio", "otro")

# (id, name, muscle, equipment, kind)
_CATALOG = [
    # Pecho
    ("press_banca_barra", "Press de banca (barra)", "pecho", "barra", "weight_reps"),
    ("press_banca_mancuerna", "Press de banca (mancuerna)", "pecho", "mancuerna", "weight_reps"),
    ("press_banca_multipower", "Press de banca (multipower)", "pecho", "multipower", "weight_reps"),
    ("press_inclinado_barra", "Press inclinado (barra)", "pecho", "barra", "weight_reps"),
    ("press_inclinado_mancuerna", "Press inclinado (mancuerna)", "pecho", "mancuerna", "weight_reps"),
    ("press_inclinado_multipower", "Press inclinado (multipower)", "pecho", "multipower", "weight_reps"),
    ("press_inclinado_maquina", "Press inclinado (máquina)", "pecho", "máquina", "weight_reps"),
    ("press_declinado_maquina", "Press declinado (máquina)", "pecho", "máquina", "weight_reps"),
    ("press_pecho_maquina", "Press de pecho (máquina)", "pecho", "máquina", "weight_reps"),
    ("press_pecho_isolateral", "Press de pecho iso-lateral (máquina)", "pecho", "máquina", "weight_reps"),
    ("contractora_pec_deck", "Contractora (pec deck)", "pecho", "máquina", "weight_reps"),
    ("aperturas_maquina", "Aperturas (máquina)", "pecho", "máquina", "weight_reps"),
    ("aperturas_mancuerna", "Aperturas (mancuerna)", "pecho", "mancuerna", "weight_reps"),
    ("cruce_poleas", "Cruce de poleas", "pecho", "polea", "weight_reps"),
    ("flexiones", "Flexiones", "pecho", "peso corporal", "reps"),
    ("fondos_paralelas", "Fondos en paralelas", "tríceps", "peso corporal", "reps"),
    # Espalda
    ("dominadas", "Dominadas", "espalda", "peso corporal", "reps"),
    ("dominada_asistida", "Dominada asistida (máquina)", "espalda", "máquina", "weight_reps"),
    ("jalon_pecho_polea", "Jalón al pecho (polea)", "espalda", "polea", "weight_reps"),
    ("jalon_pecho_maquina", "Jalón al pecho (máquina)", "espalda", "máquina", "weight_reps"),
    ("jalon_unilateral", "Jalón al pecho a una mano", "espalda", "polea", "weight_reps"),
    ("jalon_brazos_rectos", "Jalón con brazos rectos (polea)", "espalda", "polea", "weight_reps"),
    ("remo_barra", "Remo con barra", "espalda", "barra", "weight_reps"),
    ("remo_mancuerna", "Remo con mancuerna", "espalda", "mancuerna", "weight_reps"),
    ("remo_apoyo_pecho_mancuerna", "Remo inclinado con apoyo de pecho (mancuerna)", "espalda", "mancuerna", "weight_reps"),
    ("remo_polea_agarre_v", "Remo sentado agarre en V (polea)", "espalda", "polea", "weight_reps"),
    ("remo_polea_agarre_abierto", "Remo sentado agarre abierto (polea)", "espalda", "polea", "weight_reps"),
    ("remo_polea_unilateral", "Remo a una mano (polea)", "espalda", "polea", "weight_reps"),
    ("remo_sentado_maquina", "Remo sentado (máquina)", "espalda", "máquina", "weight_reps"),
    ("peso_muerto_barra", "Peso muerto (barra)", "espalda", "barra", "weight_reps"),
    ("extension_lumbar_maquina", "Extensión de espalda (máquina)", "lumbar", "máquina", "weight_reps"),
    ("hiperextensiones", "Hiperextensiones", "lumbar", "peso corporal", "reps"),
    ("encogimientos_mancuerna", "Encogimientos (mancuerna)", "espalda", "mancuerna", "weight_reps"),
    # Hombros
    ("press_militar_barra", "Press militar (barra)", "hombros", "barra", "weight_reps"),
    ("press_hombros_mancuerna", "Press de hombros (mancuerna)", "hombros", "mancuerna", "weight_reps"),
    ("press_hombros_maquina", "Press de hombros sentado (máquina)", "hombros", "máquina", "weight_reps"),
    ("press_hombros_discos", "Press de hombros (máquina de discos)", "hombros", "máquina", "weight_reps"),
    ("elevacion_lateral_mancuerna", "Elevaciones laterales (mancuerna)", "hombros", "mancuerna", "weight_reps"),
    ("elevacion_lateral_maquina", "Elevaciones laterales (máquina)", "hombros", "máquina", "weight_reps"),
    ("elevacion_lateral_polea", "Elevación lateral a una mano (polea)", "hombros", "polea", "weight_reps"),
    ("pajaros_maquina", "Pájaros / deltoides posterior (máquina)", "hombros", "máquina", "weight_reps"),
    ("face_pull", "Face pull (polea)", "hombros", "polea", "weight_reps"),
    # Bíceps
    ("curl_barra", "Curl de bíceps (barra)", "bíceps", "barra", "weight_reps"),
    ("curl_mancuerna", "Curl de bíceps (mancuerna)", "bíceps", "mancuerna", "weight_reps"),
    ("curl_biceps_polea", "Curl de bíceps (polea)", "bíceps", "polea", "weight_reps"),
    ("curl_biceps_maquina", "Curl de bíceps (máquina)", "bíceps", "máquina", "weight_reps"),
    ("curl_predicador_maquina", "Curl predicador (máquina)", "bíceps", "máquina", "weight_reps"),
    ("curl_inclinado_mancuerna", "Curl inclinado (mancuerna)", "bíceps", "mancuerna", "weight_reps"),
    ("curl_martillo_mancuerna", "Curl martillo (mancuerna)", "bíceps", "mancuerna", "weight_reps"),
    ("curl_martillo_cruzado", "Curl martillo cruzado", "bíceps", "mancuerna", "weight_reps"),
    ("curl_martillo_inclinado", "Curl martillo inclinado (mancuerna)", "bíceps", "mancuerna", "weight_reps"),
    ("curl_concentrado", "Curl concentrado", "bíceps", "mancuerna", "weight_reps"),
    # Tríceps
    ("extension_triceps_polea", "Extensión de tríceps (polea)", "tríceps", "polea", "weight_reps"),
    ("extension_triceps_polea_unilateral", "Extensión de tríceps a una mano (polea)", "tríceps", "polea", "weight_reps"),
    ("extension_triceps_maquina", "Extensión de tríceps (máquina)", "tríceps", "máquina", "weight_reps"),
    ("press_frances_barra", "Press francés (barra)", "tríceps", "barra", "weight_reps"),
    ("fondos_asistidos", "Fondos asistidos (máquina)", "tríceps", "máquina", "weight_reps"),
    ("fondos_maquina", "Fondos sentado (máquina)", "tríceps", "máquina", "weight_reps"),
    # Pierna
    ("sentadilla_barra", "Sentadilla (barra)", "cuádriceps", "barra", "weight_reps"),
    ("sentadilla_hack", "Sentadilla hack (máquina)", "cuádriceps", "máquina", "weight_reps"),
    ("sentadilla_pendulo", "Sentadilla péndulo (máquina)", "cuádriceps", "máquina", "weight_reps"),
    ("sentadilla_bulgara", "Sentadilla búlgara (mancuerna)", "cuádriceps", "mancuerna", "weight_reps"),
    ("zancadas_mancuerna", "Zancadas (mancuerna)", "cuádriceps", "mancuerna", "weight_reps"),
    ("prensa_piernas", "Prensa de piernas (máquina)", "cuádriceps", "máquina", "weight_reps"),
    ("prensa_horizontal", "Prensa horizontal (máquina)", "cuádriceps", "máquina", "weight_reps"),
    ("prensa_unilateral", "Prensa a una pierna (máquina)", "cuádriceps", "máquina", "weight_reps"),
    ("extension_cuadriceps", "Extensión de cuádriceps (máquina)", "cuádriceps", "máquina", "weight_reps"),
    ("curl_femoral_sentado", "Curl femoral sentado (máquina)", "femoral", "máquina", "weight_reps"),
    ("curl_femoral_tumbado", "Curl femoral tumbado (máquina)", "femoral", "máquina", "weight_reps"),
    ("peso_muerto_rumano_barra", "Peso muerto rumano (barra)", "femoral", "barra", "weight_reps"),
    ("hip_thrust", "Hip thrust (barra)", "glúteos", "barra", "weight_reps"),
    ("hip_thrust_multipower", "Hip thrust (multipower)", "glúteos", "multipower", "weight_reps"),
    ("abduccion_cadera", "Abducción de cadera (máquina)", "glúteos", "máquina", "weight_reps"),
    ("aduccion_cadera", "Aducción de cadera (máquina)", "cuádriceps", "máquina", "weight_reps"),
    ("patada_gluteo_maquina", "Patada de glúteo (máquina)", "glúteos", "máquina", "weight_reps"),
    ("gemelo_sentado", "Gemelo sentado (máquina)", "gemelos", "máquina", "weight_reps"),
    ("gemelo_maquina", "Gemelo de pie (máquina)", "gemelos", "máquina", "weight_reps"),
    # Abdomen
    ("crunch_maquina", "Crunch abdominal (máquina)", "abdomen", "máquina", "weight_reps"),
    ("crunch", "Crunch abdominal", "abdomen", "peso corporal", "reps"),
    ("elevacion_piernas_colgado", "Elevación de piernas colgado", "abdomen", "peso corporal", "reps"),
    ("rueda_abdominal", "Rueda abdominal", "abdomen", "otro", "reps"),
    ("plancha", "Plancha", "abdomen", "peso corporal", "duration"),
    ("plancha_lateral", "Plancha lateral", "abdomen", "peso corporal", "duration"),
    # Cuerpo completo / cardio
    ("burpees", "Burpees", "cuerpo completo", "peso corporal", "reps"),
    ("comba", "Comba", "cardio", "otro", "duration"),
    ("cinta", "Cinta de correr", "cardio", "cardio", "cardio"),
    ("bicicleta", "Bicicleta estática", "cardio", "cardio", "cardio"),
    ("eliptica", "Elíptica", "cardio", "cardio", "cardio"),
    ("remo_ergometro", "Remo (ergómetro)", "cardio", "cardio", "cardio"),
    ("escaladora", "Escaladora", "cardio", "cardio", "cardio"),
    ("caminar", "Caminar", "cardio", "cardio", "cardio"),
]

CATALOG = {
    ex_id: {"id": ex_id, "name": name, "muscle": muscle, "equipment": equipment, "kind": kind,
            "custom": False}
    for ex_id, name, muscle, equipment, kind in _CATALOG
}

# Old Hevy exercise name → catalog id. Hevy CSV exports were in English (times in local
# time); the Hevy API returned Spanish names (times in UTC). Both copies of the same
# workout ended up in the database: see scripts/migrate_hevy_history.py.
HEVY_NAMES_EN = {
    "Bench Press (Barbell)": "press_banca_barra",
    "Bench Press (Dumbbell)": "press_banca_mancuerna",
    "Bench Press (Smith Machine)": "press_banca_multipower",
    "Incline Bench Press (Dumbbell)": "press_inclinado_mancuerna",
    "Decline Bench Press (Machine)": "press_declinado_maquina",
    "Chest Press (Machine)": "press_pecho_maquina",
    "Iso-Lateral Chest Press (Machine)": "press_pecho_isolateral",
    "Butterfly (Pec Deck)": "contractora_pec_deck",
    "Chest Fly (Machine)": "aperturas_maquina",
    "Pull Up (Assisted)": "dominada_asistida",
    "Lat Pulldown (Machine)": "jalon_pecho_maquina",
    "Straight Arm Lat Pulldown (Cable)": "jalon_brazos_rectos",
    "Seated Cable Row - V Grip (Cable)": "remo_polea_agarre_v",
    "Seated Cable Row - Bar Wide Grip": "remo_polea_agarre_abierto",
    "Single Arm Cable Row": "remo_polea_unilateral",
    "Seated Row (Machine)": "remo_sentado_maquina",
    "Shoulder Press (Dumbbell)": "press_hombros_mancuerna",
    "Seated Shoulder Press (Machine)": "press_hombros_maquina",
    "Lateral Raise (Dumbbell)": "elevacion_lateral_mancuerna",
    "Lateral Raise (Machine)": "elevacion_lateral_maquina",
    "Single Arm Lateral Raise (Cable)": "elevacion_lateral_polea",
    "Rear Delt Reverse Fly (Machine)": "pajaros_maquina",
    "Bicep Curl (Cable)": "curl_biceps_polea",
    "Preacher Curl (Machine)": "curl_predicador_maquina",
    "Seated Incline Curl (Dumbbell)": "curl_inclinado_mancuerna",
    "Cross Body Hammer Curl": "curl_martillo_cruzado",
    "Seated Incline Hammer Curl (Dumbbell)": "curl_martillo_inclinado",
    "Concentration Curl": "curl_concentrado",
    "Single Arm Triceps Pushdown (Cable)": "extension_triceps_polea_unilateral",
    "Triceps Extension (Machine)": "extension_triceps_maquina",
    "Skullcrusher (Barbell)": "press_frances_barra",
    "Triceps Dip (Assisted)": "fondos_asistidos",
    "Seated Dip Machine": "fondos_maquina",
    "Hack Squat (Machine)": "sentadilla_hack",
    "Leg Press (Machine)": "prensa_piernas",
    "Leg Press Horizontal (Machine)": "prensa_horizontal",
    "Single Leg Press (Machine)": "prensa_unilateral",
    "Leg Extension (Machine)": "extension_cuadriceps",
    "Seated Leg Curl (Machine)": "curl_femoral_sentado",
    "Romanian Deadlift (Barbell)": "peso_muerto_rumano_barra",
    "Hip Thrust (Smith Machine)": "hip_thrust_multipower",
    "Hip Abduction (Machine)": "abduccion_cadera",
    "Hip Adduction (Machine)": "aduccion_cadera",
    "Rear Kick (Machine)": "patada_gluteo_maquina",
    "Seated Calf Raise": "gemelo_sentado",
}

HEVY_NAMES_ES = {
    "Press de Banca (Barra)": "press_banca_barra",
    "Press de Banca (Mancuerna)": "press_banca_mancuerna",
    "Press de Banca (Máquina Smith)": "press_banca_multipower",
    "Press de Banca Inclinado (Mancuerna)": "press_inclinado_mancuerna",
    "Press de Banca Inclinado (Máquina Smith)": "press_inclinado_multipower",
    "Press de Pecho Inclinado (Máquina)": "press_inclinado_maquina",
    "Press de Banca en Declive (Máquina)": "press_declinado_maquina",
    "Press de Pecho (Máquina)": "press_pecho_maquina",
    "Press de Pecho Iso-Lateral (Máquina)": "press_pecho_isolateral",
    "Mariposa (Pec Deck)": "contractora_pec_deck",
    "Aperturas (Máquina)": "aperturas_maquina",
    "Dominada (Asistida)": "dominada_asistida",
    "Jalón al Pecho (Cable)": "jalon_pecho_polea",
    "Jalón al Pecho (Máquina)": "jalon_pecho_maquina",
    "Jalón al Pecho a Un Brazo": "jalon_unilateral",
    "Jalón de dorsales con brazos rectos (polea)": "jalon_brazos_rectos",
    "Remo Inclinado con Apoyo de Pecho (Mancuerna)": "remo_apoyo_pecho_mancuerna",
    "Remo Sentado con Agarre en V (Cable)": "remo_polea_agarre_v",
    "Remo Sentado con Cable - Agarre Abierto": "remo_polea_agarre_abierto",
    "Jalón de Remo a Un Brazo": "remo_polea_unilateral",
    "Remo Sentado (Máquina)": "remo_sentado_maquina",
    "Extensión de Espalda (Máquina)": "extension_lumbar_maquina",
    "Press de Hombros  (Mancuerna)": "press_hombros_mancuerna",
    "Press de Hombros Sentado (Máquina)": "press_hombros_maquina",
    "Press de Hombros (Máquina de Discos)": "press_hombros_discos",
    "Elevacion Laterales (Mancuerna)": "elevacion_lateral_mancuerna",
    "Elevacion Laterales (Máquina)": "elevacion_lateral_maquina",
    "Elevación Lateral a un Brazo (Cable)": "elevacion_lateral_polea",
    "Vuelos Posteriores (Máquina)": "pajaros_maquina",
    "Curl de Bicéps (Cable)": "curl_biceps_polea",
    "Curl de Bíceps (Cable)": "curl_biceps_polea",
    "Curl de Bíceps (Máquina)": "curl_biceps_maquina",
    "Curl predicador (máquina)": "curl_predicador_maquina",
    "Curl de Bíceps Inclinado (Mancuerna)": "curl_inclinado_mancuerna",
    "Curl de Martillo Cruzado": "curl_martillo_cruzado",
    "Curls de Concentración": "curl_concentrado",
    "Tríceps con Polea": "extension_triceps_polea",
    "Extensión de Tríceps a un Brazo (Cable)": "extension_triceps_polea_unilateral",
    "Extensión de Tríceps (Máquina)": "extension_triceps_maquina",
    "Press Francés (Barra)": "press_frances_barra",
    "Fondo de Tríceps (Asistido)": "fondos_asistidos",
    "Máquina para Fondos Sentado": "fondos_maquina",
    "Sentadilla Hack (Máquina)": "sentadilla_hack",
    "Sentadilla Péndulo (Máquina)": "sentadilla_pendulo",
    "Press de Piernas": "prensa_piernas",
    "Press de Piernas Sentado": "prensa_horizontal",
    "Press a Una Pierna": "prensa_unilateral",
    "Extensión de Pierna": "extension_cuadriceps",
    "Curl de Pierna Sentado": "curl_femoral_sentado",
    "Curl de Piernas Acostado (Máquina)": "curl_femoral_tumbado",
    "Peso Muerto Romano (Barra)": "peso_muerto_rumano_barra",
    "hip trust": "hip_thrust",
    "Elevación de cadera (Máquina Smith)": "hip_thrust_multipower",
    "Abducción de Caderas": "abduccion_cadera",
    "Aducción de Caderas": "aduccion_cadera",
    "Patada trasera (máquina)": "patada_gluteo_maquina",
    "Elevación de Gemelos Sentado": "gemelo_sentado",
    "Extension de Pantorrilla (Máquina)": "gemelo_maquina",
    "Abdominal Corto (Máquina)": "crunch_maquina",
}


def hevy_name_to_id(name):
    """Catalog id for an old Hevy name, or None if unknown."""
    name = (name or "").strip()
    return HEVY_NAMES_EN.get(name) or HEVY_NAMES_ES.get(name)
