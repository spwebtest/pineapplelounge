const site = 'https://thepineapplelounge.co.uk';
export const guideLinks = {
  rules: site + '/game-rules.html',
  start: site + '/game-rules.html#start',
  activities: site + '/assets/schedule.jpg'
};

export const defaultFaq = [
  {
    id: 'rules', label: 'Group rules',
    answer: 'Be kind and respect everyone’s boundaries. Ask in the group and wait for a yes before messaging someone privately. Never pressure anyone to meet. Please read the full rules before joining in.',
    url: guideLinks.rules
  },
  {
    id: 'start', label: 'Getting started',
    answer: 'Have a wee look through the topics and pinned posts. Say hello when you feel ready. If the chat gets busy, mute notifications and catch up when it suits you.',
    url: guideLinks.start
  },
  {
    id: 'games', label: 'Joining a game',
    answer: 'Follow the game post. For Guess the Movie (Lock In), tap the clue link and send one film title privately to the bot. Wait or use /pass for another clue. Group guesses don’t count.',
    url: site + '/games.html'
  },
  {
    id: 'events', label: 'Events & socials',
    answer: 'Open the schedule and tap Socials or Club Events. Check Telegram for updates and confirm booking and entry details with the club before you go.',
    url: site + '/schedule.html'
  },
  {
    id: 'pals', label: 'What are PinePals?',
    answer: 'PinePals are our community profiles and avatars. You can meet the PinePals through the Members Lounge. You’ll need the members’ access code.',
    url: site + '/members.html'
  },
  {
    id: 'themes', label: 'Daily photo themes',
    answer: 'Look out for the day’s photo prompt in Telegram. Join in if you fancy it. Sharing a photo is always optional. The activities poster gives you a feel for the week.',
    url: guideLinks.activities
  },
  {
    id: 'privacy', label: 'Photo privacy',
    answer: 'Never save or share another member’s photos. If other people appear in your photo or video, blur them completely unless you’re posting as a couple. Check your Telegram privacy settings before sharing.',
    url: guideLinks.rules
  },
  {
    id: 'admins', label: 'Contact admins',
    answer: 'If something makes you uncomfortable or someone breaks a rule, let an admin know. Ask in the group for an admin to contact you and keep personal details out of the chat.',
    url: guideLinks.rules
  }
];
