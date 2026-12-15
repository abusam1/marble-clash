/** Display info for achievements (ids match the server and the Supabase seed data). */
export const ACHIEVEMENT_INFO: Record<string, { name: string; description: string; icon: string }> = {
  first_match: { name: 'First Roll', description: 'Finish your first online match', icon: '🎯' },
  first_win: { name: 'Winner', description: 'Win an online match', icon: '🏆' },
  five_in_line: { name: 'Full House', description: 'Match five marbles in one line', icon: '🖐️' },
  chain_3: { name: 'Chain Reaction', description: 'Make a 3x cascade', icon: '⛓️' },
  score_10k: { name: 'High Roller', description: 'Score 10,000 points in one match', icon: '⭐' },
  ten_wins: { name: 'Marble Master', description: 'Win 10 online matches', icon: '👑' },
};
