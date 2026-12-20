/* Shared read-only component registry. Compatibility is verified separately from draft selection. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PineComponentRegistry=api})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const testedGames=['polo-game','pineapple-catchphrase','pineapple-fortunes'];
const make=(id,name,category,state,description,supported=[])=>({id,name,category,state,description,supported});
const components=[
 make('intro','Intro video','Presentation','tested','Opening video, preview and skip.',testedGames),
 make('outro','Outro video','Presentation','tested','Closing video or artwork.',testedGames),
 make('background','Background music','Presentation','tested','Looping soundtrack and volume.',testedGames),
 make('celebration','Winner celebration','Presentation','tested','Winner video and victory music.',testedGames),
 make('secret-guess','Secret Guess','Participation','prototype','Private guess, lock-in and suspense.'),
 make('public-guess','Public topic guessing','Participation','prototype','Test-topic ordinary answers, suspense and host reveal.'),
 make('hot-cold','Hot or Cold distance feedback','Game flow','prototype','Approved location guesses, heat bands, first correct find.'),
 make('scotty-square-reveal','Progressive square reveal','Game flow','prototype','12/20 square boards, separate reviewed image exports.'),
 make('clue-lock-in','Six-clue Lock-In','Participation','prototype','Private single answer, pass to next clue, earliest-clue winners.'),
 make('picture-guess','Picture guessing','Participation','prototype','Approved photo and question caption; live photo delivery not yet verified.'),
 make('private-intake','Private bot intake','Participation','prototype','Test-only private submission handling.'),
 make('poll','Poll voting','Participation','planned','Reusable poll format integration.'),
 make('countdown','Countdown','Game flow','prototype','Timed entry windows; no automatic reveal.'),
 make('progressive-clues','Progressive clues','Game flow','prototype','Host releases clues one at a time.'),
 make('reveal','Answer reveal','Game flow','prototype','Host-controlled close and reveal.'),
 make('round-manager','Round manager','Game flow','prototype','Multi-round quiz progression.'),
 make('player-roster','Player roster','Players','prototype','Fixed verified roster; no automatic member lookup.'),
 make('team-selection','Team selection','Players','prototype','Optional equal-size teams; one team per player.'),
 make('team-scoring','Team scoring','Players','prototype','Scores for this game only; no group leaderboard.'),
 make('score-manager','Score manager','Results','prototype','Points from revealed quiz rounds only.'),
 make('leaderboard','Leaderboard','Results','prototype','Host-only PinePal scores and shared ranks.'),
 make('speed-bonus','Speed bonus','Results','prototype','Optional bonus; equal fastest times share it.'),
 make('double-points','Double points','Results','prototype','Optional designated rounds multiply scoring.')
];

return Object.freeze({components:Object.freeze(components.map(c=>Object.freeze({...c,supported:Object.freeze([...c.supported])})))});
});

