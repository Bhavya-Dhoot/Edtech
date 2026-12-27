"""Ben's words when Claude is slow or down, and the facts we give Claude when it is not."""
import random
import re

MAX_WORDS = 18

GREETING = "Hello? I'm Ben, and I'm very lost. My phone is dead. Can you help me?"

FALLBACK = {
    "moved": [
        "Okay, walking! My bag weighs more than me. What's next?",
        "Good, good! My feet say thank you. Now what?",
        "I'm moving! This map was upside down. Where now?",
        "Walking, walking! Something smells delicious. What's next?",
        "Yes! I feel like a local already. And now?",
        "Here I am! Three motorbikes said hello. What next?",
    ],
    "turned": [
        "Turning! Okay. And now?",
        "My big bag is turning too. And then?",
        "Okay, new view! I like it. Now what?",
        "Turned! My bag hit a tree. Sorry, tree. And then?",
        "Right, I mean, okay! I turned. What now?",
        "New street, same hungry Ben. And then?",
    ],
    "partial": [
        "I walked, and then the road stopped! Which way now?",
        "Oh! No more road. My map did not tell me that. Now what?",
        "That's the end of the street. Hello, wall. Where now?",
        "I ran out of road! My feet are confused. What next?",
        "Dead end! At least there is shade. Which way now?",
    ],
    "blocked": [
        "Ouch. That's a wall. Any other ideas?",
        "Bump! My nose found a wall. Another way?",
        "I can't walk here. My bag says ouch. What else?",
        "Hmm, no road here. Only my bad luck. Try again?",
        "Bonk! The wall won. Which way should I turn?",
    ],
    "closed": [
        "This road is closed! There's a big sign. Another way?",
        "Oh no, road closed! Even my bag is sad. What else?",
        "A closed road! Of course I found it. Another way?",
        "The sign says closed. I can read signs, not maps! Which way?",
        "No entry here. The barrier and I are friends now. What else?",
    ],
    "not_ahead": [
        "Hmm, I can't see it from here. Which way should I turn?",
        "I looked, but I only see motorbikes. Which way do I turn?",
        "It's not in front of me. Maybe I'm facing the wrong way?",
        "I can't see that place. My big hat is no help. Turn where?",
        "Not this way, I think. Should I turn first?",
    ],
    "unclear": [
        "Sorry, so many motorbikes! Could you say that again?",
        "My ears are full of traffic. One more time, please?",
        "Sorry, my hat covered my ears! Say it again?",
        "A bus went past! What did you say?",
        "Sorry, I was looking at noodles. Can you repeat that?",
    ],
    "needs_directions": [
        "Yes, that's the place! But how do I get there?",
        "I know I need to go there! Which way do I walk?",
        "Great place! My map is useless. Do I turn, or go straight?",
        "Yes please! But my feet need directions. Which way first?",
        "I want to be there! How do I start?",
    ],
    "arrived": [
        "I made it! You're the best guide in Saigon!",
        "I'm here! I'm really here! My feet are so happy!",
        "We did it! And I only got lost a little!",
        "Hooray! I found it! Well, you found it.",
        "I arrived! Someone take a photo of my happy face!",
    ],
    "off_topic": [
        "Ha! I only speak lost tourist. So, where do I go?",
        "Funny! But I'm still lost. Can you help me?",
        "I'd love to chat, but my bag is heavy. Which way?",
        "My brain is melting in this sun. Back to my problem, please!",
        "That's too clever for me. Let's try something simple?",
    ],
    "local_3": [
        "Perfect! I'll say exactly that. You saved me!",
        "Brilliant! Now I sound like I know things.",
        "Oh, that's good! Let me write it on my hand.",
        "Yes! That works! You're much smarter than my guidebook.",
        "Wonderful! I'm using that right now. Thank you!",
    ],
    "local_2": [
        "Ah, I think I get it! Good idea, thank you!",
        "Nice! I'll try that and smile a lot.",
        "Good! My guidebook never told me that.",
        "Okay, I can use that! Thanks, friend.",
        "That helps! I'll say it slowly and wave my hat.",
    ],
    "local_1": [
        "Thanks for helping! I'll try it with a big smile.",
        "Okay! I'll say that and point at things.",
        "Thank you! You're braver than me.",
        "I like it! Let's see what happens.",
        "Good try, team! I'll use my hands too.",
    ],
    "finished": [
        "I did it! No, you did it! Cảm ơn, Saigon!",
        "Best day ever! I'm not lost anymore! Cảm ơn, Saigon!",
        "You're all amazing guides! Cảm ơn, Saigon!",
        "I made it, and I still have my bag! Cảm ơn, Saigon!",
        "What a team! I'll never use a map again! Cảm ơn, Saigon!",
    ],
    "captain": [
        "Yes, captain {name}! I only hear you now. Where do I go?",
        "Captain {name}! Earplugs in, ears on you. Which way?",
        "Hello, captain {name}! Everyone else is just noise. Lead me!",
    ],
    "not_captain": [
        "Who's my captain? Say: Ben, I'm your captain!",
        "Hello? I'm waiting for: Ben, I'm your captain!",
    ],
    "stray": [
        "Who said that?! That wasn't my captain!",
        "Hey! That was not my captain's voice! Going back!",
    ],
}

FACTS = {
    "moved": "Ben walked {blocks} block(s) and is now at {place}. He has not reached {goal} yet.",
    "turned": "Ben turned and now faces another street. He has not walked yet.",
    "partial": "Ben walked {blocks} block(s), then the road ended. He could not go as far as asked.",
    "blocked": "Ben could not move. There is a wall or building in front of him.",
    "closed": "Ben could not go on. The road ahead is closed.",
    "not_ahead": "Ben did not move. The place the learner named is not straight ahead of him. He needs to turn first.",
    "unclear": "Ben did not move, because he did not understand.",
    "needs_directions": "Ben did not move. The learner named the place, but not how to get there.",
    "arrived": "Ben arrived at {goal}! He is celebrating. Do not ask for directions.",
    "off_topic": "Ben did not move. What was said is not about the task.",
    "local_3": "The learner's advice was clear and useful. Ben will use it. Thank them.",
    "local_2": "The learner's advice was partly clear, and Ben can use it. Thank them.",
    "local_1": "The learner tried to help. Ben is grateful.",
    "finished": "The learner's advice helped, and the whole mission is now complete! Ben says goodbye with 'Cảm ơn, Saigon!'",
}

_last: dict = {}


def fallback(key: str, name: str = "") -> str:
    lines = FALLBACK[key]
    choice = random.choice([l for l in lines if l != _last.get(key)] or lines)
    _last[key] = choice
    return choice.format(name=name)


def clean(text: str) -> str:
    """Speech only: no emoji, markdown or stage directions."""
    text = re.sub(r"\*[^*]*\*|\([^)]*\)|\[[^\]]*\]", " ", text)
    text = re.sub(r"[#_`~*<>|\"“”]", "", text)
    text = "".join(c for c in text if ord(c) < 0x2190 or 0x3000 < ord(c) < 0xFE00)
    return re.sub(r"\s+", " ", text).strip()


def words(text: str) -> int:
    return len(text.split())
