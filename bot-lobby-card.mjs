// Shared by the owner's preview and the test bot. Telegram IDs never appear here.
export function lobbyCard(title, capacity, id = 'preview') {
  const key=(text,action)=>({text,callback_data:'pl:'+id+':'+action});
  return {
    text:[
      '🍍 '+title,
      '',
      'Fancy joining in? There’s room for '+capacity+(capacity===1?' player.':' players.'),
      'Tap Playing to join or take the next place on the waiting list. Already in? Tap Ready when you’re set.',
      '',
      'Just watching? Checking in is optional. The host can see your first name and choice until you leave or the lobby closes (up to 12 hours).',
      'Use My status to check your place privately.'
    ].join('\n'),
    reply_markup:{inline_keyboard:[
      [key('🎮 Playing','play'),key('👀 Watching','watch')],
      [key('✅ Ready','ready'),key('📋 My status','status')],
      [key('Leave lobby','leave')]
    ]}
  };
}
