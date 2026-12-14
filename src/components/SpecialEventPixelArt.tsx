import { useEffect, useState } from 'react';
import { Eye, X } from 'lucide-react';
import type { SpecialEventId } from '../types/nba';
import { useColorMode } from '../context/ColorModeContext';
import { useSpecialEvent } from '../context/SpecialEventContext';
import { getEasternTodayIso } from '../utils/staticSchedule';

interface SpecialEventPixelSpriteProps {
  eventId: SpecialEventId;
  size?: number;
  className?: string;
  decorative?: boolean;
}

/**
 * Hand-crafted 16x16 SVG pixel art sprites rendered with crispEdges
 * for all 16 NBA calendar milestones (zero external image requests).
 */
export function SpecialEventPixelSprite({
  eventId,
  size = 24,
  className = '',
  decorative = true,
}: SpecialEventPixelSpriteProps) {
  const ariaProps = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img', 'aria-label': eventId };

  const svgProps = {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    shapeRendering: 'crispEdges' as const,
    className: `shrink-0 ${className}`,
    ...ariaProps,
  };

  switch (eventId) {
    case 'opening_night':
      // Tip-off basketball rising under golden arena spotlights
      return (
        <svg {...svgProps}>
          {/* Spotlight beams */}
          <rect x="2" y="1" width="2" height="1" fill="#FDE047" />
          <rect x="3" y="2" width="2" height="1" fill="#FEF08A" />
          <rect x="12" y="1" width="2" height="1" fill="#FDE047" />
          <rect x="11" y="2" width="2" height="1" fill="#FEF08A" />
          <rect x="7" y="1" width="2" height="1" fill="#FEF9C3" />
          {/* Rising basketball */}
          <rect x="6" y="4" width="4" height="1" fill="#EA580C" />
          <rect x="5" y="5" width="6" height="5" fill="#F97316" />
          <rect x="6" y="10" width="4" height="1" fill="#C2410C" />
          <rect x="6" y="5" width="2" height="2" fill="#FDBA74" />
          {/* Seams */}
          <rect x="7" y="4" width="1" height="7" fill="#7C2D12" />
          <rect x="5" y="7" width="6" height="1" fill="#7C2D12" />
          {/* Upward tip-off motion trails & court floor */}
          <rect x="7" y="12" width="2" height="1" fill="#FACC15" />
          <rect x="6" y="13" width="4" height="1" fill="#F59E0B" />
          <rect x="2" y="14" width="12" height="1" fill="#B45309" />
          <rect x="4" y="14" width="8" height="1" fill="#FDE047" />
        </svg>
      );

    case 'global_games':
      // Pixel Earth globe with ocean blue, emerald continents & orange NBA orbit
      return (
        <svg {...svgProps}>
          {/* Globe outer silhouette */}
          <rect x="5" y="2" width="6" height="1" fill="#0284C7" />
          <rect x="3" y="3" width="10" height="2" fill="#0EA5E9" />
          <rect x="2" y="5" width="12" height="6" fill="#0284C7" />
          <rect x="3" y="11" width="10" height="2" fill="#0369A1" />
          <rect x="5" y="13" width="6" height="1" fill="#075985" />
          {/* Highlight */}
          <rect x="4" y="3" width="2" height="2" fill="#7DD3FC" />
          {/* Americas & Europe/Africa emerald landmasses */}
          <rect x="4" y="4" width="2" height="3" fill="#22C55E" />
          <rect x="5" y="7" width="2" height="3" fill="#16A34A" />
          <rect x="9" y="4" width="3" height="2" fill="#4ADE80" />
          <rect x="10" y="6" width="2" height="3" fill="#22C55E" />
          <rect x="9" y="9" width="2" height="2" fill="#15803D" />
          {/* Orange basketball orbit ring */}
          <rect x="1" y="9" width="2" height="1" fill="#F97316" />
          <rect x="3" y="8" width="2" height="1" fill="#FB923C" />
          <rect x="11" y="7" width="2" height="1" fill="#FB923C" />
          <rect x="13" y="6" width="2" height="1" fill="#F97316" />
          {/* Mini golden star */}
          <rect x="13" y="2" width="1" height="1" fill="#FDE047" />
          <rect x="2" y="12" width="1" height="1" fill="#FEF08A" />
        </svg>
      );

    case 'nba_cup':
      // Golden NBA Cup trophy with basketball emblem & crisp sparkle pixels
      return (
        <svg {...svgProps}>
          <rect x="2" y="1" width="1" height="1" fill="#FEF08A" />
          <rect x="13" y="2" width="1" height="1" fill="#FDE047" />
          <rect x="4" y="2" width="8" height="1" fill="#FEF08A" />
          <rect x="3" y="3" width="10" height="1" fill="#FACC15" />
          <rect x="2" y="4" width="1" height="3" fill="#D97706" />
          <rect x="13" y="4" width="1" height="3" fill="#D97706" />
          <rect x="3" y="7" width="1" height="1" fill="#B45309" />
          <rect x="12" y="7" width="1" height="1" fill="#B45309" />
          <rect x="4" y="4" width="8" height="4" fill="#F59E0B" />
          <rect x="5" y="4" width="2" height="3" fill="#FDE047" />
          <rect x="10" y="4" width="2" height="4" fill="#D97706" />
          <rect x="7" y="5" width="2" height="2" fill="#EA580C" />
          <rect x="7" y="5" width="1" height="1" fill="#FB923C" />
          <rect x="5" y="8" width="6" height="1" fill="#D97706" />
          <rect x="6" y="9" width="4" height="1" fill="#F59E0B" />
          <rect x="7" y="10" width="2" height="2" fill="#FACC15" />
          <rect x="5" y="12" width="6" height="1" fill="#92400E" />
          <rect x="4" y="13" width="8" height="2" fill="#451A03" />
          <rect x="5" y="13" width="6" height="1" fill="#B45309" />
        </svg>
      );

    case 'christmas_day':
      // Pixel evergreen pine tree with golden star topper, crimson ornaments & mini basketball
      return (
        <svg {...svgProps}>
          {/* Star topper */}
          <rect x="7" y="1" width="2" height="2" fill="#FACC15" />
          <rect x="7" y="1" width="1" height="1" fill="#FEF9C3" />
          {/* Snow pixels */}
          <rect x="2" y="3" width="1" height="1" fill="#E2E8F0" />
          <rect x="13" y="4" width="1" height="1" fill="#F8FAFC" />
          {/* Tree tiers */}
          <rect x="6" y="3" width="4" height="2" fill="#16A34A" />
          <rect x="5" y="5" width="6" height="2" fill="#15803D" />
          <rect x="4" y="7" width="8" height="2" fill="#16A34A" />
          <rect x="3" y="9" width="10" height="3" fill="#15803D" />
          {/* Foliage highlights */}
          <rect x="6" y="3" width="2" height="1" fill="#4ADE80" />
          <rect x="5" y="5" width="2" height="1" fill="#22C55E" />
          <rect x="4" y="7" width="2" height="1" fill="#4ADE80" />
          <rect x="3" y="9" width="2" height="2" fill="#22C55E" />
          {/* Crimson & gold ornaments + basketball bauble */}
          <rect x="8" y="4" width="1" height="1" fill="#F43F5E" />
          <rect x="6" y="6" width="1" height="1" fill="#FACC15" />
          <rect x="9" y="7" width="2" height="2" fill="#F97316" />
          <rect x="9" y="7" width="1" height="1" fill="#FDBA74" />
          <rect x="5" y="10" width="1" height="1" fill="#F43F5E" />
          <rect x="10" y="10" width="1" height="1" fill="#FDE047" />
          {/* Trunk & red ribbon base */}
          <rect x="7" y="12" width="2" height="2" fill="#78350F" />
          <rect x="5" y="14" width="6" height="1" fill="#E11D48" />
        </svg>
      );

    case 'mlk_day':
      // Commemorative golden torch with warm flame & legacy star
      return (
        <svg {...svgProps}>
          {/* Radiant flame */}
          <rect x="7" y="1" width="2" height="1" fill="#FEF9C3" />
          <rect x="6" y="2" width="4" height="2" fill="#FACC15" />
          <rect x="5" y="4" width="6" height="2" fill="#F97316" />
          <rect x="7" y="3" width="2" height="2" fill="#FEF08A" />
          {/* Sparkles */}
          <rect x="3" y="2" width="1" height="1" fill="#FDE047" />
          <rect x="12" y="3" width="1" height="1" fill="#FEF08A" />
          {/* Golden torch bowl */}
          <rect x="4" y="6" width="8" height="1" fill="#FEF08A" />
          <rect x="5" y="7" width="6" height="2" fill="#D97706" />
          <rect x="6" y="7" width="2" height="1" fill="#FACC15" />
          {/* Torch handle */}
          <rect x="6" y="9" width="4" height="1" fill="#92400E" />
          <rect x="7" y="10" width="2" height="4" fill="#B45309" />
          <rect x="7" y="10" width="1" height="3" fill="#F59E0B" />
          {/* Base */}
          <rect x="5" y="14" width="6" height="1" fill="#78350F" />
        </svg>
      );

    case 'rivals_week':
      // Clashing crimson & cobalt lightning bolt over glowing spark
      return (
        <svg {...svgProps}>
          {/* Left crimson aura */}
          <rect x="2" y="3" width="3" height="2" fill="#E11D48" />
          <rect x="1" y="5" width="3" height="4" fill="#F43F5E" />
          <rect x="2" y="9" width="3" height="2" fill="#BE123C" />
          {/* Right cobalt aura */}
          <rect x="11" y="3" width="3" height="2" fill="#0284C7" />
          <rect x="12" y="5" width="3" height="4" fill="#38BDF8" />
          <rect x="11" y="9" width="3" height="2" fill="#0369A1" />
          {/* Center golden lightning bolt */}
          <rect x="8" y="1" width="3" height="2" fill="#FEF08A" />
          <rect x="7" y="3" width="3" height="2" fill="#FACC15" />
          <rect x="5" y="5" width="5" height="2" fill="#FDE047" />
          <rect x="6" y="7" width="5" height="2" fill="#FACC15" />
          <rect x="7" y="9" width="3" height="2" fill="#F59E0B" />
          <rect x="6" y="11" width="3" height="2" fill="#EAB308" />
          <rect x="5" y="13" width="2" height="2" fill="#FDE047" />
        </svg>
      );

    case 'pioneers_classic':
      // Vintage stitched leather basketball framed by golden laurel leaves
      return (
        <svg {...svgProps}>
          {/* Laurel wreath left */}
          <rect x="2" y="5" width="1" height="2" fill="#FACC15" />
          <rect x="1" y="7" width="1" height="3" fill="#EAB308" />
          <rect x="2" y="10" width="2" height="2" fill="#CA8A04" />
          <rect x="4" y="12" width="2" height="1" fill="#FACC15" />
          {/* Laurel wreath right */}
          <rect x="13" y="5" width="1" height="2" fill="#FACC15" />
          <rect x="14" y="7" width="1" height="3" fill="#EAB308" />
          <rect x="12" y="10" width="2" height="2" fill="#CA8A04" />
          <rect x="10" y="12" width="2" height="1" fill="#FACC15" />
          {/* Vintage leather ball */}
          <rect x="6" y="3" width="4" height="1" fill="#92400E" />
          <rect x="4" y="4" width="8" height="7" fill="#B45309" />
          <rect x="6" y="11" width="4" height="1" fill="#78350F" />
          <rect x="5" y="4" width="3" height="2" fill="#D97706" />
          {/* Classic laces */}
          <rect x="7" y="4" width="2" height="7" fill="#451A03" />
          <rect x="6" y="6" width="4" height="1" fill="#FEF3C7" />
          <rect x="6" y="8" width="4" height="1" fill="#FEF3C7" />
          {/* Bottom knot */}
          <rect x="6" y="13" width="4" height="1" fill="#FDE047" />
        </svg>
      );

    case 'trade_deadline':
      // Brass & glass hourglass with falling golden sand and twin trade arrows
      return (
        <svg {...svgProps}>
          {/* Top & bottom brass caps */}
          <rect x="4" y="1" width="8" height="2" fill="#F59E0B" />
          <rect x="5" y="1" width="6" height="1" fill="#FDE047" />
          <rect x="4" y="13" width="8" height="2" fill="#F59E0B" />
          <rect x="5" y="13" width="6" height="1" fill="#FDE047" />
          {/* Glass bulbs */}
          <rect x="5" y="3" width="6" height="3" fill="#CBD5E1" />
          <rect x="6" y="6" width="4" height="1" fill="#94A3B8" />
          <rect x="7" y="7" width="2" height="2" fill="#E2E8F0" />
          <rect x="6" y="9" width="4" height="1" fill="#94A3B8" />
          <rect x="5" y="10" width="6" height="3" fill="#CBD5E1" />
          {/* Golden sand */}
          <rect x="6" y="4" width="4" height="2" fill="#FACC15" />
          <rect x="7" y="7" width="2" height="3" fill="#F59E0B" />
          <rect x="6" y="11" width="4" height="2" fill="#FACC15" />
          {/* Twin trade arrows left/right */}
          <rect x="1" y="6" width="3" height="1" fill="#38BDF8" />
          <rect x="2" y="5" width="1" height="3" fill="#38BDF8" />
          <rect x="12" y="9" width="3" height="1" fill="#FB923C" />
          <rect x="13" y="8" width="1" height="3" fill="#FB923C" />
        </svg>
      );

    case 'presidents_day':
      // Navy & crimson patriotic shield with crisp white star & gold border
      return (
        <svg {...svgProps}>
          {/* Gold crest rim */}
          <rect x="3" y="1" width="10" height="1" fill="#FACC15" />
          <rect x="2" y="2" width="1" height="8" fill="#EAB308" />
          <rect x="13" y="2" width="1" height="8" fill="#EAB308" />
          {/* Upper navy union */}
          <rect x="3" y="2" width="10" height="5" fill="#1D4ED8" />
          <rect x="4" y="2" width="8" height="4" fill="#1E40AF" />
          {/* Crisp white star */}
          <rect x="7" y="3" width="2" height="1" fill="#FFFFFF" />
          <rect x="6" y="4" width="4" height="1" fill="#FFFFFF" />
          <rect x="7" y="5" width="2" height="1" fill="#FFFFFF" />
          {/* Lower crimson & white stripes */}
          <rect x="3" y="7" width="10" height="2" fill="#DC2626" />
          <rect x="3" y="9" width="10" height="1" fill="#F8FAFC" />
          <rect x="4" y="10" width="8" height="2" fill="#DC2626" />
          <rect x="5" y="12" width="6" height="1" fill="#F8FAFC" />
          <rect x="6" y="13" width="4" height="1" fill="#B91C1C" />
          <rect x="7" y="14" width="2" height="1" fill="#FACC15" />
        </svg>
      );

    case 'all_star':
      // Phoenix desert turquoise & sunset golden five-point pixel star
      return (
        <svg {...svgProps}>
          {/* Star top tip */}
          <rect x="7" y="1" width="2" height="2" fill="#2DD4BF" />
          <rect x="6" y="3" width="4" height="2" fill="#14B8A6" />
          {/* Horizontal star arms */}
          <rect x="1" y="5" width="14" height="2" fill="#F97316" />
          <rect x="2" y="5" width="12" height="1" fill="#FB923C" />
          <rect x="3" y="7" width="10" height="2" fill="#F59E0B" />
          {/* Lower legs */}
          <rect x="4" y="9" width="8" height="2" fill="#EA580C" />
          <rect x="3" y="11" width="3" height="2" fill="#0D9488" />
          <rect x="10" y="11" width="3" height="2" fill="#0D9488" />
          <rect x="2" y="13" width="2" height="1" fill="#2DD4BF" />
          <rect x="12" y="13" width="2" height="1" fill="#2DD4BF" />
          {/* Glowing golden center core */}
          <rect x="6" y="6" width="4" height="3" fill="#FDE047" />
          <rect x="7" y="6" width="2" height="2" fill="#FEF9C3" />
          {/* Desert sparkles */}
          <rect x="2" y="2" width="1" height="1" fill="#FDE047" />
          <rect x="13" y="2" width="1" height="1" fill="#5EEAD4" />
        </svg>
      );

    case 'play_in':
      // Electric violet & orange single-elimination tournament bracket
      return (
        <svg {...svgProps}>
          {/* Left seeds */}
          <rect x="1" y="2" width="4" height="2" fill="#A78BFA" />
          <rect x="1" y="6" width="4" height="2" fill="#8B5CF6" />
          <rect x="1" y="10" width="4" height="2" fill="#A78BFA" />
          <rect x="1" y="13" width="4" height="2" fill="#7C3AED" />
          {/* Connector lines */}
          <rect x="5" y="3" width="2" height="1" fill="#C4B5FD" />
          <rect x="5" y="7" width="2" height="1" fill="#C4B5FD" />
          <rect x="6" y="3" width="1" height="5" fill="#C4B5FD" />
          <rect x="5" y="11" width="2" height="1" fill="#C4B5FD" />
          <rect x="5" y="13" width="2" height="1" fill="#C4B5FD" />
          <rect x="6" y="11" width="1" height="3" fill="#C4B5FD" />
          {/* Middle round */}
          <rect x="7" y="5" width="3" height="2" fill="#F97316" />
          <rect x="7" y="11" width="3" height="2" fill="#FB923C" />
          <rect x="10" y="6" width="1" height="6" fill="#FDE047" />
          {/* Playoff berth golden slot */}
          <rect x="11" y="7" width="4" height="3" fill="#FACC15" />
          <rect x="12" y="8" width="2" height="1" fill="#FEF9C3" />
        </svg>
      );

    case 'playoffs':
      // Pixel basketball dropping into rim & net with spark pixels
      return (
        <svg {...svgProps}>
          <rect x="2" y="2" width="1" height="1" fill="#FDE047" />
          <rect x="13" y="1" width="1" height="1" fill="#FDBA74" />
          <rect x="6" y="1" width="4" height="1" fill="#EA580C" />
          <rect x="5" y="2" width="6" height="4" fill="#F97316" />
          <rect x="6" y="6" width="4" height="1" fill="#C2410C" />
          <rect x="6" y="2" width="2" height="1" fill="#FDBA74" />
          <rect x="7" y="2" width="1" height="4" fill="#7C2D12" />
          <rect x="5" y="4" width="6" height="1" fill="#7C2D12" />
          <rect x="3" y="8" width="10" height="1" fill="#EF4444" />
          <rect x="4" y="8" width="8" height="1" fill="#F87171" />
          <rect x="4" y="9" width="1" height="2" fill="#F8FAFC" />
          <rect x="6" y="9" width="1" height="2" fill="#E2E8F0" />
          <rect x="9" y="9" width="1" height="2" fill="#E2E8F0" />
          <rect x="11" y="9" width="1" height="2" fill="#F8FAFC" />
          <rect x="5" y="11" width="1" height="2" fill="#CBD5E1" />
          <rect x="7" y="11" width="2" height="1" fill="#F8FAFC" />
          <rect x="10" y="11" width="1" height="2" fill="#CBD5E1" />
          <rect x="6" y="13" width="1" height="2" fill="#94A3B8" />
          <rect x="9" y="13" width="1" height="2" fill="#94A3B8" />
          <rect x="7" y="14" width="2" height="1" fill="#E2E8F0" />
        </svg>
      );

    case 'draft_lottery':
      // Emerald & gold ping-pong ball lottery drum with lucky #1 sphere
      return (
        <svg {...svgProps}>
          {/* Top sparkle */}
          <rect x="2" y="2" width="1" height="1" fill="#FEF08A" />
          <rect x="13" y="2" width="1" height="1" fill="#6EE7B7" />
          {/* Glass drum */}
          <rect x="5" y="2" width="6" height="1" fill="#34D399" />
          <rect x="3" y="3" width="10" height="8" fill="#065F46" />
          <rect x="4" y="4" width="8" height="6" fill="#10B981" />
          {/* Ping-pong lottery balls inside */}
          <rect x="5" y="5" width="2" height="2" fill="#FFFFFF" />
          <rect x="9" y="4" width="2" height="2" fill="#FEF08A" />
          <rect x="7" y="7" width="3" height="3" fill="#FACC15" />
          <rect x="8" y="7" width="1" height="2" fill="#78350F" />
          <rect x="4" y="8" width="2" height="2" fill="#E2E8F0" />
          {/* Pedestal stand */}
          <rect x="5" y="11" width="6" height="1" fill="#047857" />
          <rect x="7" y="12" width="2" height="2" fill="#F59E0B" />
          <rect x="4" y="14" width="8" height="1" fill="#D97706" />
        </svg>
      );

    case 'conf_finals':
      // Split East (Cobalt) / West (Crimson) heraldic pixel shield with gold stars
      return (
        <svg {...svgProps}>
          <rect x="3" y="1" width="10" height="1" fill="#FACC15" />
          <rect x="2" y="2" width="1" height="7" fill="#EAB308" />
          <rect x="13" y="2" width="1" height="7" fill="#EAB308" />
          <rect x="3" y="2" width="5" height="8" fill="#0284C7" />
          <rect x="3" y="2" width="2" height="6" fill="#38BDF8" />
          <rect x="4" y="10" width="4" height="2" fill="#0369A1" />
          <rect x="5" y="12" width="3" height="1" fill="#075985" />
          <rect x="8" y="2" width="5" height="8" fill="#E11D48" />
          <rect x="11" y="2" width="2" height="6" fill="#FB7185" />
          <rect x="8" y="10" width="4" height="2" fill="#BE123C" />
          <rect x="8" y="12" width="3" height="1" fill="#9F1239" />
          <rect x="7" y="2" width="2" height="11" fill="#FDE047" />
          <rect x="6" y="13" width="4" height="1" fill="#EAB308" />
          <rect x="7" y="14" width="2" height="1" fill="#FACC15" />
          <rect x="4" y="5" width="2" height="2" fill="#FEF08A" />
          <rect x="10" y="5" width="2" height="2" fill="#FEF08A" />
        </svg>
      );

    case 'nba_draft':
      // Official NBA Draft fitted cap in midnight indigo with golden emblem & crisp visor
      return (
        <svg {...svgProps}>
          {/* Top button & crown */}
          <rect x="7" y="2" width="2" height="1" fill="#FACC15" />
          <rect x="4" y="3" width="8" height="2" fill="#4338CA" />
          <rect x="3" y="5" width="10" height="5" fill="#3730A3" />
          {/* Crown highlight */}
          <rect x="4" y="4" width="3" height="4" fill="#6366F1" />
          {/* Front golden draft crest */}
          <rect x="7" y="5" width="2" height="3" fill="#FACC15" />
          <rect x="6" y="6" width="4" height="1" fill="#FEF08A" />
          {/* Visor brim */}
          <rect x="2" y="10" width="13" height="2" fill="#1E1B4B" />
          <rect x="3" y="10" width="11" height="1" fill="#CBD5E1" />
          <rect x="4" y="12" width="10" height="1" fill="#312E81" />
          {/* Gala sparkles */}
          <rect x="2" y="3" width="1" height="1" fill="#FDE047" />
          <rect x="13" y="2" width="1" height="1" fill="#93C5FD" />
        </svg>
      );

    case 'nba_finals':
    default:
      // Iconic golden Larry O'Brien trophy + pixel crown gleam
      return (
        <svg {...svgProps}>
          <rect x="3" y="2" width="1" height="1" fill="#FEF9C3" />
          <rect x="12" y="1" width="1" height="1" fill="#FDE047" />
          <rect x="6" y="1" width="4" height="1" fill="#FEF08A" />
          <rect x="5" y="2" width="6" height="4" fill="#FACC15" />
          <rect x="6" y="2" width="2" height="2" fill="#FEF9C3" />
          <rect x="9" y="3" width="2" height="3" fill="#CA8A04" />
          <rect x="6" y="6" width="4" height="1" fill="#EAB308" />
          <rect x="6" y="7" width="4" height="1" fill="#FDE047" />
          <rect x="7" y="8" width="3" height="1" fill="#FACC15" />
          <rect x="6" y="9" width="3" height="2" fill="#EAB308" />
          <rect x="7" y="9" width="1" height="2" fill="#FEF08A" />
          <rect x="6" y="11" width="4" height="1" fill="#CA8A04" />
          <rect x="5" y="12" width="6" height="1" fill="#FACC15" />
          <rect x="4" y="13" width="8" height="2" fill="#78350F" />
          <rect x="5" y="13" width="6" height="1" fill="#D97706" />
          <rect x="7" y="14" width="2" height="1" fill="#FDE047" />
        </svg>
      );
  }
}

/**
 * Compact pixel-art emblem shown next to the RadarNBA wordmark during active special events.
 */
export function SpecialEventBrandEmblem() {
  const { activeEvent, effectivePixelArtEnabled } = useSpecialEvent();
  if (!activeEvent || !effectivePixelArtEnabled) return null;

  return (
    <span
      className="inline-flex items-center justify-center shrink-0 select-none"
      title={`${activeEvent.title} · ${activeEvent.subtitle}`}
    >
      <SpecialEventPixelSprite eventId={activeEvent.id} size={18} />
    </span>
  );
}

/**
 * Subtle 2px top accent hairline reflecting the active NBA milestone palette.
 */
export function SpecialEventHairline() {
  const { activeEvent } = useSpecialEvent();
  if (!activeEvent) return null;

  return (
    <div
      aria-hidden="true"
      className={`h-[2px] w-full shrink-0 ${activeEvent.hairlineClass}`}
    />
  );
}

/**
 * Dismissible, single-row editorial banner celebrating the active NBA special date
 * with optional pixel-art sprite and instant exit when in Admin live preview.
 */
export function SpecialEventBanner() {
  const { isLight } = useColorMode();
  const {
    activeEvent,
    effectivePixelArtEnabled,
    isPreviewing,
    clearPreview,
  } = useSpecialEvent();

  const todayIso = getEasternTodayIso();
  const dismissKey = activeEvent
    ? `radarnba_special_event_dismissed_${activeEvent.id}_${todayIso}`
    : '';

  const [dismissed, setDismissed] = useState<boolean>(false);

  useEffect(() => {
    if (!dismissKey || isPreviewing) {
      setDismissed(false);
      return;
    }
    try {
      setDismissed(sessionStorage.getItem(dismissKey) === '1');
    } catch {
      setDismissed(false);
    }
  }, [dismissKey, isPreviewing]);

  if (!activeEvent || (dismissed && !isPreviewing)) return null;

  const handleDismissToday = () => {
    setDismissed(true);
    if (!dismissKey) return;
    try {
      sessionStorage.setItem(dismissKey, '1');
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-3 transition-colors ${
        isLight ? activeEvent.lightBannerClass : activeEvent.darkBannerClass
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {effectivePixelArtEnabled && (
          <div
            className={`w-8 h-8 rounded-md border flex items-center justify-center shrink-0 ${
              isLight
                ? activeEvent.lightIconFrameClass
                : activeEvent.darkIconFrameClass
            }`}
          >
            <SpecialEventPixelSprite eventId={activeEvent.id} size={22} />
          </div>
        )}

        <div className="min-w-0">
          <p className="text-xs leading-snug truncate sm:whitespace-normal">
            <span
              className={`font-bold ${
                isLight ? activeEvent.lightTitleClass : activeEvent.darkTitleClass
              }`}
            >
              {activeEvent.title}
            </span>
            <span
              className={`mx-1.5 ${
                isLight ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              ·
            </span>
            <span
              className={
                isLight
                  ? activeEvent.lightSubtitleClass
                  : activeEvent.darkSubtitleClass
              }
            >
              {activeEvent.subtitle}
            </span>
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {isPreviewing ? (
          <button
            type="button"
            onClick={clearPreview}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              isLight
                ? 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-300'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>Vista previa · Salir</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleDismissToday}
            aria-label="Ocultar aviso del evento por hoy"
            title="Ocultar hoy"
            className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              isLight
                ? 'text-slate-600 hover:text-slate-950 hover:bg-slate-200/70'
                : 'text-slate-400 hover:text-white hover:bg-white/10'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
