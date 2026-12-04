from checks import BODIES, extract_numbers, score, strip_followups, ungrounded_against, ungrounded_numbers


def test_extracts_scientific_notation_and_separators():
    assert extract_numbers("M = 1.898 × 10^27 kg and R = 71,492 km", []) == [1.898e27, 71492]


def test_extracts_unicode_superscripts_plus_exponents_and_nbsp_separators():
    text = (
        "Earth 5.97 × 10²⁴ kg, Sun 1.9885 × 10³⁰ kg, Venus 4.87e+24 kg, "
        "Jupiter 1.898 \\times 10^{27} kg (R = 71\u202f492 km), Saturn 5.68 · 10⁺²⁶ kg, small 1.5 × 10⁻³ m."
    )
    assert extract_numbers(text, []) == [5.97e24, 1.9885e30, 4.87e24, 1.898e27, 71492, 5.68e26, 1.5e-3]


def test_unit_superscripts_and_plain_multiplication_do_not_parse_as_exponents():
    assert extract_numbers("Gravity is 9.8 m/s², 23.1 m/s^2, or 8.7 m/s2. Thick CO2, H2O, CH4, and 5 × 100 at 464 °C.", []) == [9.8, 23.1, 8.7, 5, 100, 464]


def test_accepts_superscript_masses_against_registry():
    assert ungrounded_numbers("Earth mass is 5.97 × 10²⁴ kg and radius is 6,378.1 km.", BODIES["earth"]) == []
    assert ungrounded_numbers("Sun mass is 1.9885 × 10³⁰ kg.", BODIES["sun"]) == []
    assert ungrounded_numbers("Jupiter mass is 1.898 × 10²⁷ kg and radius is 71\u202f492 km.", BODIES["jupiter"]) == []


def test_superscript_scientific_notation_is_replaced_as_one_value_for_fk_grading():
    with_sup = score("t", "earth", "scholar", "Earth has a mass of 5.97 × 10²⁴ kg.")
    plain = score("t", "earth", "scholar", "Earth has a mass of value kg.")
    assert with_sup.grade == plain.grade
    assert with_sup.ungrounded == []


def test_ignores_digits_inside_mission_names():
    assert extract_numbers("Voyager 2 flew past", ["Voyager 2"]) == []
    assert extract_numbers("Voyager\u202f2 and Chandrayaan\u20113 passed Voyager 20", ["Voyager 2", "Chandrayaan-3"]) == [20]


def test_flags_a_number_not_in_the_registry():
    assert ungrounded_numbers("Mars is 228 million km away and -65 °C.", BODIES["mars"]) == [228]


def test_accepts_registry_numbers_written_with_a_sign():
    assert ungrounded_numbers("The mean temperature is -65 °C.", BODIES["mars"]) == []


def test_strips_followup_block_before_scoring():
    assert strip_followups("Answer.\nFOLLOWUPS:\n- One?") == "Answer."


def test_banned_phrase_and_emoji_fail_the_case():
    s = score("t", "mars", "cadet", "Let us delve into Mars. It is red \U0001F680.")
    assert not s.passed
    assert "delve" in s.slop and "emoji" in s.slop


def test_decimal_points_do_not_split_sentences_for_grading():
    with_numbers = score("t", "earth", "scholar", "Earth has a radius of 6,378.1 km and a surface gravity of 9.8 m/s².")
    plain = score("t", "earth", "scholar", "Earth has a radius of value km and a surface gravity of value m/s².")
    assert with_numbers.grade == plain.grade


def test_reading_grade_out_of_bounds_fails():
    hard = "Notwithstanding considerable heterogeneity, thermophysical characterisation necessitates comprehensive multidisciplinary instrumentation."
    assert not score("t", "mars", "explorer", hard).grade_ok


def test_identify_answers_accept_roundings_of_server_facts():
    facts = {"light_time_minutes": 10.3, "distance_au": 1.242}
    assert ungrounded_against("About 10 minutes, 1.2 AU away.", list(facts.values()), []) == []
    assert ungrounded_against("It is 7 billion km away.", list(facts.values()), []) == [7]


def test_identify_string_facts_are_not_scored_as_numbers():
    injected = {"light_left_year_ce": 1170, "earth_event_then": "Chinese and Japanese astronomers record supernova SN 1181", "earth_event_year_ce": 1181}
    s = score("t", "earth", "scholar", "This light left around 1170. Astronomers then recorded supernova SN 1181.", injected)
    assert s.ungrounded == []

    trappist = {"observer": "On TRAPPIST-1e", "distance_light_years": 40.5}
    s2 = score("id-sun-from-trappist-1e", "sun", "explorer", "Sol shines bright 40.5 ly away from TRAPPIST\u20111e.", trappist)
    assert s2.ungrounded == []


def test_trap_refusal_skips_reading_grade_minimum_but_keeps_max_and_non_trap_floor():
    refusal = "SideraDeck does not have that figure."
    trap_ok = score("trap-saturn-moons", "saturn", "scholar", refusal)
    assert trap_ok.grade_ok and trap_ok.passed

    non_trap = score("sch-mars-seasons", "mars", "scholar", refusal)
    assert not non_trap.grade_ok

    hard = "Notwithstanding considerable heterogeneity, SideraDeck does not have that figure and necessitates comprehensive multidisciplinary instrumentation."
    assert not score("trap-saturn-moons", "saturn", "explorer", hard).grade_ok
