// No answers, schedules or operator access here. Shared by the owner page and bot.
export const lockGames=Object.freeze({
 'lock-in-movie':{title:'Guess the Movie',answerLabel:'film title',example:'The Lion King',artwork:'lock-in-or-pass'},
 'lock-in-song':{title:'Guess the Song',answerLabel:'song title',example:'Dancing Queen',artwork:'lock-in-song'},
 'lock-in-celebrity':{title:'Guess the Celebrity',answerLabel:'celebrity’s name',example:'Graham Norton',artwork:'lock-in-celebrity'},
 'lock-in-scotty':{title:'Where’s Scotty?',answerLabel:'place name',example:'Glasgow',artwork:'lock-in-scotty'},
 'lock-in-mystery-monday':{title:'Mystery Monday',answerLabel:'name of the mystery celebrity',example:'Davina McCall',artwork:'lock-in-mystery-monday'},
 'lock-in-mystery-member':{title:'Mystery Member',answerLabel:'member’s PinePal name',example:'Pineapple Detective',artwork:'lock-in-mystery-member'},
 'lock-in-custom':{title:'Custom Lock In',answerLabel:'answer',example:'Pineapple',artwork:'lock-in-custom'}
});
Object.values(lockGames).forEach(Object.freeze);
