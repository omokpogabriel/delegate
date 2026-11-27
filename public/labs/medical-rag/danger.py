"""Danger-sign rules: plain code that runs BEFORE retrieval and the model.

Why rules and not RAG? Search and language models are probabilistic: they can rank the wrong
guideline first or simply miss a phrase. A missed emergency is the one error a triage tool
cannot make, so emergencies are caught by deterministic rules you can read, test and sign off.

Teaching placeholder: these patterns are NOT clinically reviewed. In a real product a doctor
owns this list, and every change is tested against a fixed set of emergency cases.
"""
import re

# (danger sign, regular expression). Patterns run on lower-case text.
# Watch out for Pidgin: "fit" means "can" ("I no fit breathe"), so never match a bare "fit"
# to mean a convulsion.
RULES = [
    ("convulsions", r"convuls|seizure|jerking|\bfitting\b|having fits"),
    ("difficult breathing", r"can'?t breathe|cannot breathe|hard to breathe|difficult(y)? (in )?breathing"
                            r"|short(ness)? of breath|no fit breathe|breath dey cut|struggling to breathe"),
    ("unconscious, fainting or confused", r"unconscious|passed out|faint|not waking|confus|talking nonsense"
                                         r"|not making sense|e no dey talk well"),
    ("stiff neck", r"stiff neck|neck (is |dey |be )?stiff|can'?t bend (my|his|her) neck"),
    ("bleeding", r"vomit(ing|ed)? blood|blood in (my |his |her )?(stool|poo|vomit|urine)|black stool"
                 r"|bleeding (heavily|from)|gum dey bleed|gums? (are |is )?bleeding|nose (is |dey )?bleed"),
    ("yellow eyes or dark urine", r"yellow eyes|eyes (are |dey |don )?(turn )?yellow|cola[- ]?(coloured )?urine"
                                  r"|coke[- ]coloured urine|dark urine|urine (is |dey )?(very )?dark"),
    ("severe dehydration", r"can'?t (drink|keep (anything|water|food) down)|no fit drink|not passed urine"
                           r"|no urine|sunken eyes|rice[- ]water"),
    ("chest pain", r"chest pain|pain in (my |his |her )?chest|chest (dey )?pain"),
    ("sudden worst headache", r"worst headache|worst ever headache|headache like (a )?(thunder|hammer)"),
    ("one-sided weakness", r"one side of (my|his|her) body|can'?t move (my|his|her) (arm|leg)|face (is )?dropping"),
]
COMPILED = [(name, re.compile(pattern)) for name, pattern in RULES]


def check_danger(text: str) -> list[str]:
    """Return the names of all danger signs mentioned in the text (empty list if none)."""
    lower = text.lower()
    return [name for name, pattern in COMPILED if pattern.search(lower)]


if __name__ == "__main__":
    # Quick self-test: run `python danger.py`.
    assert check_danger("He started jerking and won't wake up") == ["convulsions"]
    assert "difficult breathing" in check_danger("Doctor, I no fit breathe well since morning")
    assert check_danger("I no fit go toilet for three days") == []   # "fit" = "can", not a convulsion
    assert "stiff neck" in check_danger("my neck dey stiff and my head dey break")
    assert check_danger("my body dey hot and cold dey catch me") == []
    print("danger.py: all checks passed")
